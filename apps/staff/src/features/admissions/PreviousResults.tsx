import type { AdmissionsPreviousResult } from "@mtb/api";
import { formatPercent } from "@mtb/domain";
import { Button, Input } from "@mtb/ui";
import { today } from "./shared";

/**
 * "Previous academic details" on the admission form (change request, 03-Dec-2026): the exams or classes the child
 * passed before MTB, with the same boxes as section G of the blank admission form (examination passed, year, board or
 * university, roll no., obtained and total marks; the percentage is worked out). Optional: a child coming to a first
 * school has none. On admission the lines go on the student's record, where they are corrected afterwards.
 */

/** One line as typed. A line with every box empty is left out when the application is saved. */
export interface PrevRow {
  exam: string;
  board: string;
  year: string;
  rollNo: string;
  obtained: string;
  total: string;
}

export const EMPTY_PREV: PrevRow = { exam: "", board: "", year: "", rollNo: "", obtained: "", total: "" };
export const MAX_PREV = 8;

const THIS_YEAR = Number(today().slice(0, 4));
const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
const blank = (r: PrevRow) => Object.values(r).every((v) => v.trim() === "");

/** "86.4%" once both marks are in, else null. */
export function prevPercent(r: { obtained: number; total: number }): string | null {
  return r.total > 0 && Number.isFinite(r.obtained) && r.obtained >= 0 && r.obtained <= r.total ? formatPercent((r.obtained / r.total) * 100) : null;
}

/** The lines to send: empty ones dropped, text trimmed, numbers as numbers. */
export function prevBody(rows: PrevRow[]): AdmissionsPreviousResult[] {
  return rows.filter((r) => !blank(r)).map((r) => ({ exam: r.exam.trim(), board: r.board.trim(), year: num(r.year), rollNo: r.rollNo.replace(/\s/g, ""), obtained: num(r.obtained), total: num(r.total) }));
}

/**
 * What is wrong, keyed as the server names the fields ("previousResults.0.total", counting only the lines that are
 * sent), so a server message lands on the same box. The rules are the student record's own.
 */
export function prevErrors(rows: PrevRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  const sent = prevBody(rows);
  sent.forEach((r, i) => {
    const at = (f: string, message: string) => {
      out[`previousResults.${i}.${f}`] ??= message;
    };
    if (r.exam.length < 3) at("exam", "Enter the exam or class passed, e.g. Matric (9th & 10th).");
    else if (r.exam.length > 80) at("exam", "Keep this under 80 letters.");
    else if (sent.findIndex((x) => x.exam.toLowerCase() === r.exam.toLowerCase() && x.year === r.year) < i) at("exam", `${r.exam} (${r.year}) is entered twice.`);
    if (r.board.length < 3) at("board", "Enter the board or school, e.g. BISE Bahawalpur.");
    else if (r.board.length > 60) at("board", "Keep this under 60 letters.");
    if (!Number.isInteger(r.year) || r.year < 1990 || r.year > THIS_YEAR) at("year", `Enter a year from 1990 to ${THIS_YEAR}.`);
    if (r.rollNo && !/^[A-Za-z0-9-]{1,12}$/.test(r.rollNo)) at("rollNo", "Up to 12 letters or digits.");
    if (!Number.isInteger(r.total) || r.total < 1 || r.total > 2000) at("total", "Enter the total marks, 1 to 2,000.");
    if (!Number.isFinite(r.obtained) || r.obtained < 0) at("obtained", "Enter the marks obtained.");
    else if (Number.isInteger(r.total) && r.obtained > r.total) at("obtained", "Marks obtained can't be more than the total.");
  });
  return out;
}

/** "Matric (9th & 10th), BISE Bahawalpur, 2026 · roll no. 123456 · 950 / 1,100 (86.4%)", for the review and the panel. */
export function prevLine(r: AdmissionsPreviousResult): string {
  const pct = prevPercent(r);
  return `${r.exam}, ${r.board}, ${r.year}${r.rollNo ? ` · roll no. ${r.rollNo}` : ""} · ${r.obtained} / ${r.total}${pct ? ` (${pct})` : ""}`;
}

export function PreviousResultsFields({ rows, onChange, error }: { rows: PrevRow[]; onChange: (rows: PrevRow[]) => void; error: (field: string) => string | undefined }) {
  // Errors are numbered over the lines that will be sent, so an empty line in between does not shift them.
  let sentIndex = -1;
  const set = (i: number, patch: Partial<PrevRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="grid gap-3">
      {rows.map((r, i) => {
        const n = blank(r) ? -1 : ++sentIndex;
        const err = (f: string) => (n < 0 ? undefined : error(`previousResults.${n}.${f}`));
        const pct = prevPercent({ obtained: num(r.obtained), total: num(r.total) });
        return (
          <fieldset key={i} className="m-0 grid gap-3 rounded-lg border border-border p-3">
            <legend className="mtb-label px-1">{rows.length > 1 ? `Result ${i + 1}` : "Last exam or class passed"}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Examination or class passed" placeholder="Matric (9th & 10th)" value={r.exam} error={err("exam")} onChange={(e) => set(i, { exam: e.target.value })} />
              <Input label="Board, university or school" placeholder="BISE Bahawalpur" value={r.board} error={err("board")} onChange={(e) => set(i, { board: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Input label="Year" inputMode="numeric" placeholder={String(THIS_YEAR)} value={r.year} error={err("year")} onChange={(e) => set(i, { year: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
              <Input label="Roll no." mono value={r.rollNo} error={err("rollNo")} onChange={(e) => set(i, { rollNo: e.target.value })} help={err("rollNo") ? undefined : "If the result has one."} />
              <Input label="Marks obtained" inputMode="decimal" value={r.obtained} error={err("obtained")} onChange={(e) => set(i, { obtained: e.target.value.replace(/[^0-9.]/g, "") })} />
              <Input label="Total marks" inputMode="numeric" value={r.total} error={err("total")} onChange={(e) => set(i, { total: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-small">
              <span className="text-ink-muted" aria-live="polite">
                Percentage: <b className="tabular-nums text-ink">{pct ?? "—"}</b>
              </span>
              {(rows.length > 1 || !blank(r)) && (
                <Button size="sm" variant="quiet" icon="trash" onClick={() => onChange(rows.length > 1 ? rows.filter((_, k) => k !== i) : [EMPTY_PREV])}>
                  {rows.length > 1 ? "Remove this result" : "Clear"}
                </Button>
              )}
            </div>
          </fieldset>
        );
      })}
      {error("previousResults") && <p className="m-0 text-small text-danger-ink">{error("previousResults")}</p>}
      {rows.length < MAX_PREV && (
        <div>
          <Button size="sm" icon="plus" onClick={() => onChange([...rows, EMPTY_PREV])}>
            Add another result
          </Button>
        </div>
      )}
    </div>
  );
}
