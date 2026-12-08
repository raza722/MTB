import {
  ApiError,
  dataImportApi,
  dataImportQueries,
  fileToBase64,
  IMPORT_ACTION_LABEL,
  IMPORT_STATUS_LABEL,
  saveImportFile,
  type ImportBatch,
  type ImportBatchDetail,
  type ImportBatchStatus,
  type ImportKind,
  type ImportKindCode,
  type ImportMode,
  type ImportRow,
  type ImportRowAction,
} from "@mtb/api";
import { formatCount, formatDateTime } from "@mtb/domain";
import { Banner, Button, Checkbox, cx, DataTable, EmptyState, Icon, Pagination, Panel, Radio, Segmented, Skeleton, StatusBadge, Stepper, useToast, type Column } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useIdempotencyKey } from "../../app/idempotency";
import { useCtx } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { SetupPage } from "./shared";

/* Setup › Data import (Requirements Revision #01, R3). */

const ACTION_TONE: Record<ImportRowAction, "success" | "info" | "neutral" | "danger"> = { NEW: "success", UPDATE: "info", SKIP: "neutral", ERROR: "danger" };
const STATUS_TONE: Record<ImportBatchStatus, "success" | "warning" | "danger" | "neutral" | "info"> = {
  PREVIEW: "info",
  IMPORTING: "warning",
  DONE: "success",
  PARTIAL: "warning",
  FAILED: "danger",
  DISCARDED: "neutral",
};
const PERMISSION_LABEL: Record<string, string> = {
  "warehouse.manage": "Receive and issue stock",
  "library.manage": "Issue, return and catalogue books",
  "hr.manage": "Edit staff records",
  "admissions.manage": "Run admissions and merit lists",
};
const STEPS = ["Choose what to import", "Upload the filled file", "Check the rows", "Done"];

function message(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.";
}

export function ImportPage({ batchId, onBatch }: { batchId: string | undefined; onBatch: (id: string | undefined) => void }) {
  const ctx = useCtx();
  const single = ctx.campus !== "ALL";
  return (
    <SetupPage title="Data import" meta={single ? campusLabel(ctx.campus) : "All campuses"}>
      {!single && (
        <Banner tone="info" title="Choose a campus to import.">
          Imported records always belong to one campus. Below is the history of every campus.
        </Banner>
      )}
      {single && <ImportPanel batchId={batchId} onBatch={onBatch} />}
      <HistoryPanel onOpen={single ? (b) => onBatch(b.id) : undefined} />
    </SetupPage>
  );
}

/* ---------------------------------------------------------------- The import itself */

function ImportPanel({ batchId, onBatch }: { batchId: string | undefined; onBatch: (id: string | undefined) => void }) {
  const ctx = useCtx();
  const kinds = useQuery(dataImportQueries.kinds(ctx));
  const [kindCode, setKindCode] = useState<ImportKindCode | null>(null);
  const batch = useQuery({ ...dataImportQueries.batch(ctx, batchId ?? ""), enabled: Boolean(batchId) });
  const kind = kinds.data?.find((k) => k.kind === (batch.data?.kind ?? kindCode)) ?? null;
  const detail = batchId ? batch.data : undefined;
  const step = detail ? (detail.status === "PREVIEW" ? 2 : 3) : kind ? 1 : 0;

  const restart = () => {
    setKindCode(null);
    onBatch(undefined);
  };
  return (
    <Panel
      id="import-now"
      title="Import from Excel"
      description="Fill the template in Excel, upload it, check every row, then import. Nothing is saved until you press Import."
      actions={
        step > 0 && (
          <Button size="sm" variant="ghost" icon="arrowLeft" onClick={restart}>
            Start again
          </Button>
        )
      }
    >
      <div className="grid gap-4">
        <Stepper steps={STEPS} current={step} label="Import steps" />
        {kinds.isError && <Banner tone="danger">{message(kinds.error)}</Banner>}
        {batch.isError && <Banner tone="danger">{message(batch.error)}</Banner>}
        {step === 0 && <KindPicker kinds={kinds.data} loading={kinds.isLoading} onPick={(k) => setKindCode(k.kind)} />}
        {step === 1 && kind && <Upload kind={kind} onPreview={(d) => onBatch(d.id)} />}
        {step >= 2 && detail && kind && <Preview kind={kind} detail={detail} />}
        {batchId && batch.isLoading && <Skeleton height={240} />}
      </div>
    </Panel>
  );
}

function KindPicker({ kinds, loading, onPick }: { kinds: ImportKind[] | undefined; loading: boolean; onPick: (k: ImportKind) => void }) {
  if (loading || !kinds) return <Skeleton height={160} />;
  return (
    <div className="setup-tiles">
      {kinds.map((k) => (
        <button
          key={k.kind}
          type="button"
          className={cx("setup-tile text-left", !k.canImport && "opacity-60")}
          disabled={!k.canImport}
          onClick={() => onPick(k)}
          style={{ cursor: k.canImport ? "pointer" : "not-allowed" }}
        >
          <span className="setup-tile-icon" aria-hidden="true">
            <Icon name={k.kind === "INV_ITEM" ? "warehouse" : k.kind === "LIB_TITLE" ? "book" : k.kind === "HR_STAFF" ? "hr" : "admissions"} size={18} />
          </span>
          <span className="setup-tile-title">{k.label}</span>
          <span className="setup-tile-desc">
            {k.description}
            {!k.canImport && <span className="block pt-1 text-ink-muted">Needs “{PERMISSION_LABEL[k.permission] ?? k.permission}” ({k.module}) at this campus.</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

function Upload({ kind, onPreview }: { kind: ImportKind; onPreview: (d: ImportBatchDetail) => void }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const template = useMutation({
    mutationFn: () => dataImportApi.template(ctx, kind.kind),
    onSuccess: (f) => saveImportFile(f),
  });
  const preview = useMutation({
    mutationFn: async (f: File) => dataImportApi.preview(ctx, { kind: kind.kind, fileName: f.name, contentBase64: await fileToBase64(f) }),
    onSuccess: (d) => {
      queryClient.setQueryData(dataImportQueries.batch(ctx, d.id).queryKey, d);
      void queryClient.invalidateQueries({ queryKey: dataImportQueries.batches(ctx).queryKey });
      onPreview(d);
    },
  });
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5_000_000) {
      toast({ tone: "danger", title: "File too large", message: "A file can be up to 5 MB. Split it into smaller files." });
      return;
    }
    preview.mutate(f);
  };
  const required = kind.columns.filter((c) => c.required).map((c) => c.header);
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 rounded-md border border-border p-4 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="grid gap-1">
          <span className="font-medium">1. Download the template for {kind.label.toLowerCase()}</span>
          <span className="text-small text-ink-muted">
            The {kind.sheet} sheet has the columns and one example row. The Notes sheet explains each column; the other sheets list the codes valid at {campusLabel(ctx.campus)}.
            Needed in every row: {required.join(", ")}.
          </span>
        </div>
        <Button icon="download" loading={template.isPending} loadingLabel="Preparing…" onClick={() => template.mutate()}>
          Download template
        </Button>
      </div>
      {template.error && <Banner tone="danger">{message(template.error)}</Banner>}
      <div
        className={`hr-drop${over ? " is-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files[0]);
        }}
      >
        <span className="text-title-3">2. Drop the filled file here</span>
        <span className="text-small text-ink-muted">Excel (.xlsx) or CSV, up to 2,000 rows. Every row is checked with the same rules as the {kind.module} screens; nothing is saved yet.</span>
        <Button icon="upload" loading={preview.isPending} loadingLabel="Checking the rows…" onClick={() => fileRef.current?.click()}>
          Choose file
        </Button>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" hidden onChange={(e) => pick(e.target.files?.[0] ?? undefined)} />
      </div>
      {preview.isPending && <Banner tone="info">Checking every row against the {kind.module} rules. A large file takes a minute or two.</Banner>}
      {preview.error && <Banner tone="danger" title="The file was not accepted.">{message(preview.error)}</Banner>}
    </div>
  );
}

/* ---------------------------------------------------------------- Preview and result */

type RowFilter = "ALL" | ImportRowAction | "PROBLEM";

const PREVIEW_PAGE = 25;

function Preview({ kind, detail }: { kind: ImportKind; detail: ImportBatchDetail }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilterState] = useState<RowFilter>(detail.errorRows > 0 && detail.status === "PREVIEW" ? "ERROR" : "ALL");
  // A file can hold 2,000 rows: the preview shows them 25 a page, back to the first page when the filter changes (audit, 07-Dec-2026).
  const [page, setPage] = useState(1);
  const setFilter = (f: RowFilter) => {
    setFilterState(f);
    setPage(1);
  };
  const [mode, setMode] = useState<ImportMode>("VALID");
  const key = useIdempotencyKey(detail.id, mode);
  const done = detail.status !== "PREVIEW";
  const ready = detail.newRows + detail.updateRows;
  const put = (d: ImportBatchDetail) => {
    queryClient.setQueryData(dataImportQueries.batch(ctx, d.id).queryKey, d);
    void queryClient.invalidateQueries({ queryKey: dataImportQueries.batches(ctx).queryKey });
  };
  const anyway = useMutation({
    mutationFn: (r: { rowNo: number; value: boolean }) => dataImportApi.setCreateAnyway(ctx, detail.id, r.rowNo, r.value),
    onSuccess: put,
  });
  const commit = useMutation({
    mutationFn: () => dataImportApi.commit(ctx, detail.id, { mode, rowVer: detail.rowVer }, key),
    onSuccess: (d) => {
      put(d);
      setFilter("ALL");
      toast({
        tone: d.importedRows > 0 ? "success" : "danger",
        title: d.importedRows > 0 ? `${formatCount(d.importedRows)} row${d.importedRows === 1 ? "" : "s"} imported` : "Nothing was imported",
        message: d.failedRows ? `${formatCount(d.failedRows)} refused` : `${kind.label} at ${campusLabel(ctx.campus)}`,
      });
    },
  });
  const discard = useMutation({ mutationFn: () => dataImportApi.discard(ctx, detail.id), onSuccess: put });
  const failed = useMutation({ mutationFn: () => dataImportApi.failedRows(ctx, detail.id), onSuccess: (f) => saveImportFile(f) });

  const shown = detail.rows.filter((r) =>
    filter === "ALL" ? true : filter === "PROBLEM" ? r.action === "ERROR" || r.result === "FAILED" : r.action === filter,
  );
  const headers = Object.fromEntries(detail.columns.map((c) => [c.key, c.header]));
  const firstCols = detail.columns.filter((c) => c.required).slice(0, 2);
  const problems = detail.errorRows + detail.failedRows;
  const columns: Array<Column<ImportRow>> = [
    { key: "rowNo", header: "Row", align: "right", width: 56, render: (r) => <span className="mtb-num">{r.rowNo}</span> },
    {
      key: "action",
      header: done ? "Result" : "Status",
      width: 120,
      render: (r) =>
        done && r.result ? (
          <StatusBadge status={r.result === "IMPORTED" ? "success" : "danger"}>{r.result === "IMPORTED" ? "Imported" : "Refused"}</StatusBadge>
        ) : (
          <StatusBadge status={ACTION_TONE[r.action]}>{IMPORT_ACTION_LABEL[r.action]}</StatusBadge>
        ),
    },
    ...firstCols.map((c) => ({ key: `v-${c.key}`, header: c.header, render: (r: ImportRow) => r.values[c.key] ?? <span className="text-ink-subtle">—</span> })),
    {
      key: "message",
      header: done ? "What happened" : "What will happen",
      render: (r) => {
        const text = r.result === "FAILED" ? r.resultMessage : r.result === "IMPORTED" ? r.resultRef || r.message : r.message;
        return (
          <span className="grid gap-0.5">
            {r.column && r.action === "ERROR" && <span className="text-small font-medium text-danger-ink">{headers[r.column] ?? r.column}</span>}
            <span className="text-small">{text ?? (r.action === "NEW" ? "Will be added." : "")}</span>
          </span>
        );
      },
    },
    {
      key: "anyway",
      header: "Create anyway",
      width: 130,
      render: (r) =>
        r.likelyDuplicate && !done ? (
          <Checkbox
            label="Different person"
            checked={r.createAnyway}
            disabled={anyway.isPending}
            onChange={(e) => anyway.mutate({ rowNo: r.rowNo, value: e.target.checked })}
          />
        ) : r.likelyDuplicate ? (
          <span className="text-small text-ink-muted">{r.createAnyway ? "Ticked" : "—"}</span>
        ) : null,
    },
  ];

  return (
    <div className="grid gap-4">
      <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            ["Rows in the file", detail.totalRows],
            ["New", detail.newRows],
            ["Update", detail.updateRows],
            ["Skip (already on record)", detail.skipRows],
            [done ? "Imported" : "With problems", done ? detail.importedRows : detail.errorRows],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-md bg-surface-sunken p-3">
            <dt className="text-small text-ink-muted">{k}</dt>
            <dd className="m-0 text-title-3 tabular-nums">{formatCount(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-small text-ink-muted">
        {detail.fileName} · {detail.kindLabel} · {detail.campusName} · uploaded {formatDateTime(detail.createdAt)} by {detail.createdBy}
        {detail.importedAt && ` · imported ${formatDateTime(detail.importedAt)} by ${detail.importedBy ?? ""}`}
      </p>
      {detail.notices.map((n) => (
        <Banner key={n} tone="info">
          {n}
        </Banner>
      ))}
      {!done && detail.duplicateRows > 0 && (
        <Banner tone="warning" title={`${formatCount(detail.duplicateRows)} row${detail.duplicateRows === 1 ? " looks" : "s look"} like someone already on record.`}>
          They are held back. Tick “Different person” only after checking that it really is someone new.
        </Banner>
      )}
      {done && (
        <Banner tone={detail.status === "DONE" ? "success" : detail.status === "PARTIAL" ? "warning" : detail.status === "FAILED" ? "danger" : "info"} title={IMPORT_STATUS_LABEL[detail.status]}>
          {detail.status === "DISCARDED"
            ? "This file was closed without importing."
            : `${formatCount(detail.importedRows)} imported${detail.failedRows ? `, ${formatCount(detail.failedRows)} refused` : ""}${detail.skipRows ? `, ${formatCount(detail.skipRows)} already on record` : ""}${detail.errorRows ? `, ${formatCount(detail.errorRows)} left out with problems` : ""}.`}
          {detail.note && ` ${detail.note}`}
        </Banner>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          aria-label="Show rows"
          value={filter}
          onChange={(v) => setFilter(v as RowFilter)}
          options={[
            { value: "ALL", label: `All ${detail.totalRows}` },
            { value: "PROBLEM", label: `Problems ${problems}` },
            { value: "NEW", label: `New ${detail.newRows}` },
            { value: "UPDATE", label: `Update ${detail.updateRows}` },
            { value: "SKIP", label: `Skip ${detail.skipRows}` },
          ]}
        />
        {problems > 0 && (
          <Button size="sm" icon="download" loading={failed.isPending} onClick={() => failed.mutate()}>
            Download rows to fix
          </Button>
        )}
      </div>
      <DataTable
        caption="Rows of the file"
        rows={shown.slice((page - 1) * PREVIEW_PAGE, page * PREVIEW_PAGE)}
        rowKey="rowNo"
        columns={columns}
        density="dense"
        maxHeight={520}
        empty={<EmptyState icon="checkCircle" title="No rows here" />}
        pagination={shown.length > PREVIEW_PAGE ? <Pagination page={page} pageSize={PREVIEW_PAGE} total={shown.length} onPageChange={setPage} /> : undefined}
      />
      {anyway.error && <Banner tone="danger">{message(anyway.error)}</Banner>}
      {!done && (
        <div className="grid gap-3 rounded-md border border-border p-4">
          <span className="font-medium">Import</span>
          <Radio name="import-mode" label={`Import the ${formatCount(ready)} row${ready === 1 ? "" : "s"} without problems; leave the others out`} checked={mode === "VALID"} onChange={() => setMode("VALID")} />
          <Radio
            name="import-mode"
            label="All rows or none: import only if every row goes in"
            checked={mode === "ALL"}
            disabled={detail.errorRows > 0}
            onChange={() => setMode("ALL")}
          />
          {detail.errorRows > 0 && <span className="text-small text-ink-muted">All or none needs a file with no problems. Download the rows to fix, correct them in Excel and upload again.</span>}
          {commit.error && <Banner tone="danger">{message(commit.error)}</Banner>}
          {discard.error && <Banner tone="danger">{message(discard.error)}</Banner>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon="check" loading={commit.isPending} loadingLabel="Importing…" disabled={ready === 0 || (mode === "ALL" && detail.errorRows > 0)} onClick={() => commit.mutate()}>
              Import {formatCount(ready)} row{ready === 1 ? "" : "s"}
            </Button>
            <Button loading={discard.isPending} onClick={() => discard.mutate()}>
              Close without importing
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- History */

function HistoryPanel({ onOpen }: { onOpen: ((b: ImportBatch) => void) | undefined }) {
  const ctx = useCtx();
  const q = useQuery(dataImportQueries.batches(ctx));
  const failed = useMutation({
    mutationFn: (b: ImportBatch) => dataImportApi.failedRows({ ...ctx, campus: b.campus as typeof ctx.campus }, b.id),
    onSuccess: (f) => saveImportFile(f),
  });
  const columns: Array<Column<ImportBatch>> = [
    {
      key: "createdAt",
      header: "Uploaded",
      render: (b) => (
        <span className="grid">
          <span>{formatDateTime(b.createdAt)}</span>
          <span className="text-small text-ink-muted">{b.createdBy}</span>
        </span>
      ),
    },
    {
      key: "fileName",
      header: "File",
      render: (b) => (
        <span className="grid">
          <span className="mtb-num">{b.fileName}</span>
          <span className="text-small text-ink-muted">
            {b.kindLabel}
            {ctx.campus === "ALL" ? ` · ${b.campusName}` : ""}
          </span>
        </span>
      ),
    },
    { key: "totalRows", header: "Rows", align: "right", render: (b) => <span className="mtb-num">{formatCount(b.totalRows)}</span> },
    { key: "importedRows", header: "Imported", align: "right", render: (b) => <span className="mtb-num">{formatCount(b.importedRows)}</span> },
    { key: "skipRows", header: "Skipped", align: "right", render: (b) => <span className="mtb-num">{formatCount(b.skipRows)}</span> },
    { key: "errorRows", header: "Problems", align: "right", render: (b) => <span className="mtb-num">{formatCount(b.errorRows + b.failedRows)}</span> },
    { key: "status", header: "Status", render: (b) => <StatusBadge status={STATUS_TONE[b.status]}>{IMPORT_STATUS_LABEL[b.status]}</StatusBadge> },
    {
      key: "actions",
      header: "",
      render: (b) => (
        <span className="flex flex-wrap justify-end gap-1">
          {onOpen && (
            <Button size="sm" variant="ghost" onClick={() => onOpen(b)}>
              Open
            </Button>
          )}
          {b.errorRows + b.failedRows > 0 && (
            <Button size="sm" variant="ghost" icon="download" onClick={() => failed.mutate(b)}>
              Rows to fix
            </Button>
          )}
        </span>
      ),
    },
  ];
  return (
    <Panel id="import-history" title="Import history" description="Every file uploaded here, who uploaded and imported it, and what happened to its rows.">
      {q.isError && <Banner tone="danger">{message(q.error)}</Banner>}
      {failed.error && <Banner tone="danger">{message(failed.error)}</Banner>}
      <DataTable
        caption="Import history"
        rows={q.data ?? []}
        rowKey="id"
        loading={q.isLoading}
        columns={columns}
        empty={<EmptyState icon="upload" title="No imports yet" description="Files you upload appear here, with what happened to each row." />}
      />
    </Panel>
  );
}
