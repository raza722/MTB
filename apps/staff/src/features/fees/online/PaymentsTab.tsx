import { feesOnlineApi, feesOnlineQueries, ONLINE_STATUS_LABEL, type OnlineChannelCode, type OnlineChannels, type OnlinePayment, type OnlinePaymentStatus } from "@mtb/api";
import { formatCount, formatDate, formatDateTime, formatRs, type IsoDate } from "@mtb/domain";
import {
  AnimatedNumber,
  Banner,
  Button,
  buttonClassName,
  DataTable,
  DatePicker,
  EmptyState,
  Input,
  KeyValue,
  Select,
  SidePanel,
  StatCard,
  StatusBadge,
  Textarea,
  useToast,
  type Column,
} from "@mtb/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { campusLabel } from "../../../app/shell/campus";
import { useIdempotencyKey } from "../../../app/idempotency";
import { useCan, useCtx } from "../../../app/session";
import { errorText, feeToday, LoadError } from "../shared";
import { OnlineStatusBadge } from "./shared";

const SOURCE_LABEL: Record<OnlinePayment["source"], string> = {
  NOTIFY: "The bank's message",
  RETURN: "Brought back by the parent's browser",
  SETTLEMENT: "Made from the bank's settlement file",
};

function PaymentPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery(feesOnlineQueries.payment(id));
  const p = q.data;
  const toast = useToast();
  const queryClient = useQueryClient();
  const canCollect = useCan("fees.bank"); // the receipt is posted on the bank desk
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const key = useIdempotencyKey(id, "receipt");
  const refresh = () => void queryClient.invalidateQueries({ queryKey: feesOnlineQueries.all() });
  const review = useMutation({
    mutationFn: () => feesOnlineApi.review(id, { note: note.trim(), rowVer: p?.rowVer ?? 0 }),
    onSuccess: () => {
      toast({ title: "Marked as reviewed" });
      setNote("");
      setTried(false);
      refresh();
    },
  });
  const receipt = useMutation({
    mutationFn: () => feesOnlineApi.makeReceipt(id, key),
    onSuccess: (r) => {
      toast({ title: `Receipt ${r.receiptNo ?? ""} made`, message: "The voucher now shows the payment." });
      refresh();
    },
  });
  return (
    <SidePanel
      open
      wide
      onClose={onClose}
      title={p ? `Online payment ${p.txnRef}` : "Online payment"}
      description={p ? `${p.studentName} (${p.grNo}) · bill ${p.voucherNo} · ${p.channelName}` : undefined}
      footer={
        p ? (
          <>
            <span />
            <div className="flex flex-wrap gap-2">
              {p.canReceipt && canCollect && (
                <Button variant="primary" icon="receipt" loading={receipt.isPending} onClick={() => receipt.mutate()}>
                  Make receipt
                </Button>
              )}
              {p.receiptNo && (
                <Link to="/fees/receipts/$receiptNo" params={{ receiptNo: p.receiptNo }} className={buttonClassName({ variant: "secondary" })}>
                  Open receipt {p.receiptNo}
                </Link>
              )}
            </div>
          </>
        ) : undefined
      }
    >
      {q.isLoading && <div className="h-64 animate-pulse rounded-md bg-surface-sunken" aria-busy="true" />}
      {q.error && <LoadError what="This payment" error={q.error} onRetry={() => void q.refetch()} />}
      {p && (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <OnlineStatusBadge status={p.status} />
            {p.needsReview && <StatusBadge status="pending">Needs review</StatusBadge>}
          </div>
          {p.state === "MISMATCH" && (
            <Banner tone="warning" title="No receipt was made for this money.">
              {p.note ?? "The amount did not match the voucher."} {p.canReceipt && "Make the receipt here once the voucher can take it (a smaller amount is taken as a part payment), or refund the parent and mark it reviewed."}
            </Banner>
          )}
          {p.state === "REVERSED" && (
            <Banner tone="danger" title={`The bank reversed this payment on ${p.reversedAt ? formatDateTime(p.reversedAt) : "—"}.`}>
              The receipt is not cancelled automatically. If the money really went back, ask to cancel receipt {p.receiptNo ?? ""} in the usual way, then mark this reviewed.
            </Banner>
          )}
          {p.status === "MISMATCH" && p.state === "RECEIVED" && (
            <Banner tone="warning" title="The bank's settlement file shows another amount.">
              The school received {formatRs(p.amount)}; the bank's file says {formatRs(p.settledAmount ?? 0)}. Check with the bank, then mark this reviewed.
            </Banner>
          )}
          <KeyValue
            items={[
              ["Amount paid", formatRs(p.amount)],
              ["The voucher needed", p.amountDue != null ? formatRs(p.amountDue) : "—"],
              ["Paid at", formatDateTime(p.paidAt)],
              ["Received by the school", formatDateTime(p.receivedAt)],
              ["How it arrived", SOURCE_LABEL[p.source]],
              ["Campus", campusLabel(p.campus)],
              ["Receipt", p.receiptNo ?? "Not made"],
              ["In the bank's file", p.settlementMatch ? `${p.settledOn ? formatDate(p.settledOn) : ""} · ${formatRs(p.settledAmount ?? 0)}` : "Not yet"],
              ...(p.createdBy ? ([["Made by", p.createdBy]] as Array<[string, string]>) : []),
              ...(p.reviewedAt ? ([["Reviewed", `${p.reviewedBy ?? ""}, ${formatDateTime(p.reviewedAt)}: ${p.reviewNote ?? ""}`]] as Array<[string, string]>) : []),
            ]}
          />
          {p.note && p.state !== "MISMATCH" && <p className="m-0 text-small text-ink-muted">{p.note}</p>}
          {receipt.error && <Banner tone="danger">{errorText(receipt.error)}</Banner>}
          {p.needsReview && (
            <div className="grid gap-2 rounded-md border border-border p-3">
              <Textarea
                label="What was done"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="For example: refunded by the bank on 2 Dec; receipt cancellation asked."
                error={tried && !note.trim() ? "Say what was done about this payment." : review.error ? errorText(review.error) : undefined}
              />
              <div>
                <Button
                  icon="check"
                  loading={review.isPending}
                  onClick={() => {
                    setTried(true);
                    if (note.trim()) review.mutate();
                  }}
                >
                  Mark reviewed
                </Button>
              </div>
            </div>
          )}
          {p.rawPayload && (
            <details className="text-small">
              <summary className="cursor-pointer text-ink-muted">The bank's message as received</summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-surface-sunken p-3">{p.rawPayload}</pre>
              {p.reversalPayload && <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-surface-sunken p-3">{p.reversalPayload}</pre>}
            </details>
          )}
        </div>
      )}
    </SidePanel>
  );
}

const monthStart = (d: IsoDate) => `${d.slice(0, 8)}01`;

export function PaymentsTab({ channels }: { channels: OnlineChannels | undefined }) {
  const ctx = useCtx();
  const today = feeToday();
  const [from, setFrom] = useState<IsoDate>(monthStart(today));
  const [to, setTo] = useState<IsoDate>(today);
  const [channel, setChannel] = useState<OnlineChannelCode | "">("");
  const [status, setStatus] = useState<OnlinePaymentStatus | "">("");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  const list = useQuery({ ...feesOnlineQueries.payments(ctx, { from, to, channel, status, q }), placeholderData: keepPreviousData });
  const d = list.data;
  const t = d?.totals;
  // Channel and Receipt take the width their text needs and the others are trimmed: the fixed widths added up to 920px
  // beside the 180px student column, so the table scrolled sideways on a 1280-1366px laptop (audit, 07-Dec-2026).
  const columns: Array<Column<OnlinePayment>> = [
    { key: "paidAt", header: "Paid", width: 150, render: (p) => <span className="mtb-num whitespace-nowrap">{formatDateTime(p.paidAt)}</span> },
    { key: "channel", header: "Channel", minWidth: 0, render: (p) => p.channelName },
    {
      key: "student",
      header: "Student",
      minWidth: 160,
      render: (p) => (
        <span className="grid">
          <span className="font-medium">{p.studentName}</span>
          <span className="text-small text-ink-muted">
            {p.grNo} · bill {p.voucherNo}
          </span>
        </span>
      ),
    },
    { key: "txnRef", header: "Bank reference", width: 150, render: (p) => <span className="mtb-num">{p.txnRef}</span> },
    { key: "amount", header: "Amount", align: "right", width: 110, render: (p) => <span className="mtb-num">{formatRs(p.amount)}</span> },
    { key: "receiptNo", header: "Receipt", minWidth: 0, render: (p) => (p.receiptNo ? <span className="mtb-num">{p.receiptNo}</span> : <span className="text-ink-muted">None</span>) },
    {
      key: "status",
      header: "Status",
      width: 150,
      render: (p) => (
        <span className="flex flex-wrap items-center gap-1">
          <OnlineStatusBadge status={p.status} />
          {p.needsReview && <StatusBadge status="pending">Review</StatusBadge>}
        </span>
      ),
    },
  ];
  const channelOptions = (d?.channels ?? channels?.channels ?? []).map((c) => ({ value: c.code, label: c.name }));
  return (
    <div className="grid gap-4">
      {list.isError && <LoadError what="Online payments" error={list.error} onRetry={() => void list.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Online payments" icon="receipt" loading={list.isLoading} value={<AnimatedNumber value={t?.count ?? 0} format={formatCount} />} foot={`${formatRs(t?.receipted ?? 0)} on receipts`} />
        <StatCard label="Matched with the bank" icon="checkCircle" loading={list.isLoading} value={<AnimatedNumber value={t?.matched ?? 0} format={formatCount} />} foot={`${formatCount(t?.received ?? 0)} waiting for the bank's file`} onClick={() => setStatus("MATCHED")} />
        <StatCard label="Mismatch" icon="alertCircle" tone={(t?.mismatch ?? 0) > 0 ? "warning" : "neutral"} loading={list.isLoading} value={<AnimatedNumber value={t?.mismatch ?? 0} format={formatCount} />} foot="No receipt, or the bank's amount differs" onClick={() => setStatus("MISMATCH")} />
        <StatCard label="Reversed by the bank" icon="refresh" tone={(t?.reversed ?? 0) > 0 ? "danger" : "neutral"} loading={list.isLoading} value={<AnimatedNumber value={t?.reversed ?? 0} format={formatCount} />} foot="The office reviews the receipt" onClick={() => setStatus("REVERSED")} />
      </div>
      <DataTable
        caption={`Online payments, ${campusLabel(ctx.campus)}`}
        columns={columns}
        rows={d?.rows ?? []}
        rowKey="id"
        loading={list.isLoading}
        onRowClick={(p) => setOpen(p.id)}
        toolbar={
          <div className="flex w-full flex-wrap items-end gap-3">
            <div className="w-full sm:w-44">
              <DatePicker label="From" value={from} onValueChange={(v) => v && setFrom(v)} today={today} maxDate={to} />
            </div>
            <div className="w-full sm:w-44">
              <DatePicker label="To" value={to} onValueChange={(v) => v && setTo(v)} today={today} minDate={from} />
            </div>
            <div className="w-full sm:w-52">
              <Select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as OnlineChannelCode | "")} options={[{ value: "", label: "Every channel" }, ...channelOptions]} />
            </div>
            <div className="w-full sm:w-44">
              <Select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value as OnlinePaymentStatus | "")}
                options={[{ value: "", label: "Every status" }, ...(Object.keys(ONLINE_STATUS_LABEL) as OnlinePaymentStatus[]).map((s) => ({ value: s, label: ONLINE_STATUS_LABEL[s] }))]}
              />
            </div>
            <div className="w-full sm:w-64">
              <Input label="Search" placeholder="Name, G.R., bill, reference or receipt" icon="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
        }
        footer={d && d.rows.length > 0 ? { student: `${formatCount(d.rows.length)} ${d.rows.length === 1 ? "payment" : "payments"}`, amount: <span className="mtb-num font-semibold">{formatRs(t?.amount ?? 0)}</span> } : undefined}
        empty={
          <EmptyState
            icon="receipt"
            title="No online payments in these dates"
            description={
              status || channel || q
                ? "Clear the filters or choose other dates."
                : "When a parent pays a voucher from home, the payment shows here with its receipt."
            }
          />
        }
      />
      {open && <PaymentPanel id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
