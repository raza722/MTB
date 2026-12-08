import { Pagination, type Column, type SortState } from "@mtb/ui";
import { useState, type ReactNode } from "react";

/** Rows on one page of a long table that the page splits itself (the server sends the whole list). */
export const CLIENT_PAGE_SIZE = 25;

/** The same order DataTable sorts in by itself: numbers as numbers, text without case, empty values last. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
function compareValues(a: unknown, b: unknown): number {
  const empty = (v: unknown) => v === null || v === undefined || v === "";
  if (empty(a) || empty(b)) return empty(a) ? (empty(b) ? 0 : 1) : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

const isPlain = (v: unknown) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";

export interface ClientPages<Row> {
  /** The columns, sortable where the table sorted by itself before (a column whose key is a plain value of the row). */
  columns: Array<Column<Row>>;
  /** The rows of the page on screen. */
  rows: Row[];
  sort: SortState | undefined;
  onSortChange: (next: SortState) => void;
  /** Pass to DataTable's `pagination`; undefined when everything fits on one page. */
  pagination: ReactNode;
}

/**
 * Pages a long table on the client, 25 rows at a time: a whole session in one table drew thousands of rows at once
 * (audit, 07-Dec-2026). DataTable stops sorting by itself once it shows pages, so this keeps that sorting (ascending,
 * descending, then the page's own order) over the whole list. `resetOn` holds the filters: when one changes the table
 * goes back to page 1. Ticked rows live in the page's own state, so they stay ticked across pages.
 */
export function useClientPages<Row extends object>(rows: Row[], columns: Array<Column<Row>>, resetOn: unknown[], pageSize = CLIENT_PAGE_SIZE): ClientPages<Row> {
  const filterKey = JSON.stringify(resetOn);
  const [at, setAt] = useState<{ key: string; page: number }>({ key: filterKey, page: 1 });
  const [sort, setSort] = useState<SortState | undefined>(undefined);
  const plain = (key: string) => rows.some((r) => isPlain((r as Record<string, unknown>)[key]));
  const shownColumns = columns.map((c) => ({ ...c, sortable: c.sortable !== false && plain(c.key) }));
  let sorted = rows;
  if (sort) {
    const sign = sort.dir === "asc" ? 1 : -1;
    const k = sort.key;
    sorted = [...rows].sort((a, b) => sign * compareValues((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  const last = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(at.key === filterKey ? at.page : 1, last);
  const setPage = (p: number) => setAt({ key: filterKey, page: p });
  return {
    columns: shownColumns,
    rows: sorted.slice((page - 1) * pageSize, page * pageSize),
    sort,
    onSortChange: (next) => {
      // A third press on the same column goes back to the page's own order, as the table did by itself.
      setSort(sort && sort.key === next.key && sort.dir === "desc" ? undefined : next);
      setPage(1);
    },
    pagination: sorted.length > pageSize ? <Pagination page={page} pageSize={pageSize} total={sorted.length} onPageChange={setPage} /> : undefined,
  };
}
