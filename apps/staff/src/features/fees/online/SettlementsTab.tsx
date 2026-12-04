import { feesOnlineApi, feesOnlineQueries, type OnlineChannelCode, type OnlineChannels, type OnlineSettlement, type OnlineSettlementLine } from "@mtb/api";
import { formatCount, formatDate, formatDateTime, formatRs } from "@mtb/domain";
import { Banner, Button, buttonClassName, DataTable, EmptyState, Icon, Panel, Select, StatusBadge, useToast, type Column } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { campusLabel } from "../../../app/shell/campus";
import { useIdempotencyKey } from "../../../app/idempotency";
import { useCan, useCtx } from "../../../app/session";
import { errorText, LoadError } from "../shared";
import { MatchBadge } from "./shared";

function MakeReceipt({ line, onDone }: { line: OnlineSettlementLine; onDone: (s: OnlineSettlement) => void }) {
  const toast = useToast();
  const key = useIdempotencyKey(line.id, "line-receipt");
  const make = useMutation({
    mutationFn: () => feesOnlineApi.lineReceipt(line.id, key),
    onSuccess: (s) => {
      const made = s.lines?.find((l) => l.id === line.id);
      toast({ title: `Receipt ${made?.receiptNo ?? ""} made`, message: "Made from the bank's settlement file." });
      onDone(s);
    },
    onError: (e) => toast({ title: "No receipt was made", message: errorText(e), tone: "danger" }),
  });
  return (
    <Button size="sm" icon="receipt" loading={make.isPending} onClick={(e) => (e.stopPropagation(), make.mutate())}>
      Make receipt
    </Button>
  );
}

function FileLines({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery(feesOnlineQueries.settlement(id));
  const queryClient = useQueryClient();
  const canCollect = useCan("fees.bank"); // the receipt is posted on the bank desk
  const s = q.data;
  const columns: Array<Column<OnlineSettlementLine>> = [
    { key: "lineNo", header: "Row", width: 60, align: "right", render: (l) => <span className="mtb-num">{l.lineNo}</span> },
    { key: "txnRef", header: "Bank reference", width: 180, render: (l) => <span className="mtb-num">{l.txnRef ?? "—"}</span> },
    {
      key: "bill",
      header: "Bill / student",
      render: (l) => (
        <span className="grid">
          <span className="mtb-num">{l.voucherNo ?? "—"}</span>
          {l.studentName && (
            <span className="text-small text-ink-muted">
              {l.studentName} · {l.grNo}
            </span>
          )}
        </span>
      ),
    },
    { key: "amount", header: "Bank's amount", align: "right", width: 120, render: (l) => <span className="mtb-num">{l.amount != null ? formatRs(l.amount) : "—"}</span> },
    { key: "paidOn", header: "Paid on", width: 110, render: (l) => (l.paidOn ? formatDate(l.paidOn) : "—") },
    {
      key: "match",
      header: "Result",
      width: 280,
      render: (l) => (
        <span className="grid gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <MatchBadge match={l.match} />
            {l.receiptNo && <span className="mtb-num text-small">{l.receiptNo}</span>}
          </span>
          {l.note && <span className="text-small text-ink-muted">{l.note}</span>}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      width: 150,
      render: (l) =>
        l.canReceipt && canCollect ? (
          <MakeReceipt
            line={l}
            onDone={(next) => {
              queryClient.setQueryData(feesOnlineQueries.settlement(id).queryKey, next);
              void queryClient.invalidateQueries({ queryKey: feesOnlineQueries.all() });
            }}
          />
        ) : null,
    },
  ];
  return (
    <Panel
      id="settlement-lines"
      title={s ? `${s.fileName}` : "Settlement file"}
      description={
        s
          ? `${s.channelName} · ${campusLabel(s.campus)} · imported ${formatDateTime(s.uploadedAt)}${s.uploadedBy ? ` by ${s.uploadedBy}` : ""}${s.account ? ` · settles into ${s.account.bankName}${s.account.last4 ? ` ••${s.account.last4}` : ""}` : ""}`
          : undefined
      }
      actions={
        <Button size="sm" variant="quiet" icon="x" onClick={onClose}>
          Close
        </Button>
      }
    >
      {q.error && <LoadError what="This file" error={q.error} onRetry={() => void q.refetch()} />}
      {s && (
        <div className="mb-3 flex flex-wrap gap-2 text-small">
          <StatusBadge status="success">{`${formatCount(s.matched)} matched`}</StatusBadge>
          {s.amountDiff > 0 && <StatusBadge status="warning">{`${formatCount(s.amountDiff)} amount differs`}</StatusBadge>}
          {s.noNotice > 0 && <StatusBadge status="info">{`${formatCount(s.noNotice)} no message from the bank`}</StatusBadge>}
          {s.notFound > 0 && <StatusBadge status="danger">{`${formatCount(s.notFound)} not found`}</StatusBadge>}
          {s.other > 0 && <StatusBadge status="neutral">{`${formatCount(s.other)} unreadable or repeated`}</StatusBadge>}
        </div>
      )}
      <DataTable caption="Rows of the settlement file" columns={columns} rows={s?.lines ?? []} rowKey="id" loading={q.isLoading} density="dense" />
    </Panel>
  );
}

export function SettlementsTab({ channels, file, setFile }: { channels: OnlineChannels | undefined; file?: string; setFile: (id: string | undefined) => void }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const list = useQuery(feesOnlineQueries.settlements(ctx));
  const [channel, setChannel] = useState<OnlineChannelCode | "">("");
  const [picked, setPicked] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: () => feesOnlineApi.importSettlement(ctx, channel as OnlineChannelCode, picked as File),
    onSuccess: (s) => {
      toast({ title: `${s.fileName} imported`, message: `${formatCount(s.matched)} of ${formatCount(s.rows)} rows matched.` });
      setPicked(null);
      if (input.current) input.current.value = "";
      queryClient.setQueryData(feesOnlineQueries.settlement(s.id).queryKey, s);
      void queryClient.invalidateQueries({ queryKey: feesOnlineQueries.all() });
      setFile(s.id);
    },
  });
  const columns: Array<Column<OnlineSettlement>> = [
    { key: "uploadedAt", header: "Imported", width: 160, render: (s) => <span className="mtb-num whitespace-nowrap">{formatDateTime(s.uploadedAt)}</span> },
    { key: "fileName", header: "File", render: (s) => <span className="font-medium">{s.fileName}</span> },
    { key: "channelName", header: "Channel", width: 170 },
    ...(ctx.campus === "ALL" ? [{ key: "campus", header: "Campus", width: 80 } as Column<OnlineSettlement>] : []),
    { key: "rows", header: "Rows", align: "right", width: 70, render: (s) => formatCount(s.rows) },
    { key: "matched", header: "Matched", align: "right", width: 90, render: (s) => formatCount(s.matched) },
    {
      key: "issues",
      header: "To look at",
      width: 200,
      render: (s) => {
        const n = s.amountDiff + s.noNotice + s.notFound;
        return n === 0 ? <span className="text-ink-muted">Nothing</span> : <StatusBadge status="warning">{`${formatCount(n)} rows`}</StatusBadge>;
      },
    },
    { key: "amount", header: "Amount", align: "right", width: 130, render: (s) => <span className="mtb-num">{formatRs(s.amount)}</span> },
  ];
  const channelOptions = (channels?.channels ?? []).map((c) => ({ value: c.code, label: c.name }));
  return (
    <div className="grid gap-4">
      <Panel
        id="settlement-import"
        title="Import the bank's settlement file"
        description="Each day the bank or JazzCash sends a file of the payments it settled into the school's account. Import it to check every payment against it."
        actions={
          <a href={feesOnlineApi.templateUrl(ctx)} className={buttonClassName({ size: "sm", variant: "quiet" })} download>
            <Icon name="download" size={16} />
            Empty file with the columns
          </a>
        }
      >
        {ctx.campus === "ALL" ? (
          <p className="m-0 text-small text-ink-muted">Choose a campus at the top to import its file.</p>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-64">
                <Select label="Channel the file came from" value={channel} onChange={(e) => setChannel(e.target.value as OnlineChannelCode | "")} options={[{ value: "", label: "Choose…" }, ...channelOptions]} />
              </div>
              <label className="grid gap-1 text-small">
                <span className="text-ink-muted">File (CSV or Excel .xlsx)</span>
                <input ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setPicked(e.target.files?.[0] ?? null)} />
              </label>
              <Button variant="primary" icon="upload" disabled={!channel || !picked} loading={upload.isPending} onClick={() => upload.mutate()}>
                Import
              </Button>
            </div>
            <p className="m-0 text-small text-ink-muted">
              The first row names the columns. Read: Transaction ref (or Tran auth ID, RRN), Bill number (or Consumer number, voucher number), Amount, Paid on. The same file is imported once.
            </p>
            {upload.error && <Banner tone="danger">{errorText(upload.error)}</Banner>}
          </div>
        )}
      </Panel>
      {list.isError && <LoadError what="Settlement files" error={list.error} onRetry={() => void list.refetch()} />}
      <DataTable
        caption={`Settlement files, ${campusLabel(ctx.campus)}`}
        columns={columns}
        rows={list.data?.files ?? []}
        rowKey="id"
        loading={list.isLoading}
        onRowClick={(s) => setFile(s.id)}
        empty={<EmptyState icon="file" title="No settlement file imported yet" description="Import the bank's daily file to match its rows with the payments received." />}
      />
      {file && <FileLines id={file} onClose={() => setFile(undefined)} />}
    </div>
  );
}
