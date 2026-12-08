// Fees › Bank desk (Requirements Revision #01, R2a / R2c, 30-Nov-2026): money that reached MTB's bank accounts — paid
// fee vouchers from deposit slips, cheques and online transfers — entered from the bank statement, apart from the cash
// counter. One statement (method, bank, date) is set once; each line is then a voucher or G.R. number, the reference and
// the amount. Receipts are posted by the counter's own receipt procedure (late fine worked out on the deposit date).
import { ApiError, bankDeskApi, bankDeskQueries, newIdempotencyKey, PAYMENT_METHOD_LABEL, type BankDeskEntry, type BankDeskFind, type BankDeskRow, type Receipt } from "@mtb/api";
import { formatCount, formatDate, formatRs, formatTime, type IsoDate } from "@mtb/domain";
import {
  AmountInput,
  Banner,
  Button,
  DataTable,
  DatePicker,
  EmptyState,
  Input,
  KeyValue,
  Panel,
  Segmented,
  Select,
  SidePanel,
  Skeleton,
  StatCard,
  StatusBadge,
  Textarea,
  useToast,
  type Column,
} from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { Page, PageHeader, RequirePermission } from "../../../app/shell/page";
import { useLakhFoot } from "../../../app/preferences";
import { useCtx, useReadOnly } from "../../../app/session";
import { BANKS } from "../schemas";
import { errorText, feeToday, FeesNav, LoadError } from "../shared";

type DeskMethod = BankDeskEntry["method"];
const METHODS: Array<{ value: DeskMethod; label: string }> = [
  { value: "BANK", label: "Bank deposit" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "ONLINE", label: "Online transfer" },
];
const WALLETS = ["Raast", "JazzCash", "Easypaisa"];
const REF_LABEL: Record<DeskMethod, string> = { BANK: "Slip number", CHEQUE: "Cheque number", ONLINE: "Transaction ID" };
const DATE_LABEL: Record<DeskMethod, string> = { BANK: "Deposit date", CHEQUE: "Cheque date", ONLINE: "Transfer date" };

/** The statement being entered: set once, kept for every line of the batch. */
interface Statement {
  method: DeskMethod;
  bank: string;
  date: IsoDate | null;
}

interface Posted {
  receipt: Receipt;
  key: string;
  reference: string;
}

function methodLabel(m: BankDeskRow["method"]) {
  return m === "ONLINE" ? "Online transfer" : PAYMENT_METHOD_LABEL[m];
}

/** One payment: the voucher / G.R. number, what is owed on the statement date, the reference and the amount. */
function EntryCard({ statement, onPosted, readOnly }: { statement: Statement; onPosted: (p: Posted) => void; readOnly: boolean }) {
  const ctx = useCtx();
  const toast = useToast();
  const keyRef = useRef<HTMLInputElement>(null);
  const [keyDraft, setKeyDraft] = useState("");
  const [key, setKey] = useState("");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [idem, setIdem] = useState(() => newIdempotencyKey());
  const asOf = statement.date ?? feeToday();
  const found = useQuery(bankDeskQueries.find(ctx, key, asOf));
  const f: BankDeskFind | undefined = found.data;

  const lookUp = () => {
    const k = keyDraft.trim().toUpperCase();
    if (!k) return;
    setKey(k);
    setAmount(null);
  };
  // the amount starts at what is due on the statement date (the whole voucher for a voucher number)
  const suggested = f ? (f.kind === "VOUCHER" ? f.total : f.dueNow || f.total) : null;
  const shownAmount = amount ?? suggested;

  const errors: Record<string, string> = {};
  if (!statement.date) errors.date = `Enter the ${DATE_LABEL[statement.method].toLowerCase()} from the statement.`;
  if ((statement.method === "BANK" || statement.method === "CHEQUE") && !statement.bank) errors.bank = "Choose the bank.";
  if (!reference.trim()) errors.reference = `Enter the ${REF_LABEL[statement.method].toLowerCase()}.`;
  if (!shownAmount || shownAmount <= 0) errors.amount = "Enter the amount on the statement.";
  else if (f && shownAmount > f.total) errors.amount = `More than owed on ${formatDate(asOf)} (${formatRs(f.total)}).`;

  const post = useMutation({
    mutationFn: (allowDuplicate: boolean) =>
      bankDeskApi.post(
        ctx,
        {
          key,
          method: statement.method,
          bank: statement.bank,
          reference: reference.trim(),
          depositDate: statement.date!,
          amount: shownAmount!,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(allowDuplicate ? { allowDuplicate: true } : {}),
        },
        allowDuplicate ? `${idem}-dup` : idem,
      ),
    onSuccess: (receipt) => {
      toast({ title: `Receipt ${receipt.receiptNo} posted`, message: `${receipt.studentName} · ${formatRs(receipt.total)} · ${reference.trim()}` });
      onPosted({ receipt, key, reference: reference.trim() });
      setKeyDraft("");
      setKey("");
      setReference("");
      setAmount(null);
      setNote("");
      setTried(false);
      setIdem(newIdempotencyKey());
      setTimeout(() => keyRef.current?.focus(), 30);
    },
  });
  const err = post.error instanceof ApiError ? post.error : null;
  const duplicate = err?.code === "DUPLICATE_REFERENCE";
  const submit = () => {
    setTried(true);
    if (f && Object.keys(errors).length === 0) post.mutate(false);
  };

  return (
    <Panel id="entry" title="Enter a payment" description="Voucher number or G.R. number, then the reference and amount from the statement. Enter moves on.">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <Input
              ref={keyRef}
              label="Voucher or G.R. number"
              value={keyDraft}
              mono
              autoFocus
              placeholder="KC-FV-2627-000123 or KC-S-5932"
              onChange={(e) => setKeyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  lookUp();
                }
              }}
              disabled={readOnly}
            />
          </div>
          <Button icon="search" onClick={lookUp} disabled={readOnly || !keyDraft.trim()}>
            Find
          </Button>
        </div>
        {key && found.isLoading && <Skeleton height={120} />}
        {key && found.error && <Banner tone="danger" title="Not found">{errorText(found.error)}</Banner>}
        {f && (
          <div className="grid gap-3 rounded-md border border-border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="grid gap-0.5">
                <b>
                  {f.student.name} <span className="mtb-mono text-small font-normal text-ink-muted">{f.student.grNo}</span>
                </b>
                <span className="text-small text-ink-muted">
                  {f.student.father ? `${f.student.father} · ` : ""}
                  {f.student.classSection}
                </span>
              </span>
              {f.kind === "VOUCHER" ? (
                <StatusBadge status={f.voucherStatus === "OVERDUE" ? "warning" : "info"}>{`Voucher ${f.voucherNo} · ${f.voucherStatus === "PART_PAID" ? "part paid" : (f.voucherStatus ?? "").toLowerCase()}`}</StatusBadge>
              ) : (
                <StatusBadge status="neutral">All open dues</StatusBadge>
              )}
            </div>
            <DataTable
              density="dense"
              searchable={false}
              rowKey="chargeId"
              rows={f.lines}
              columns={[
                { key: "head", header: "Charge" },
                { key: "dueDate", header: "Due", render: (l) => formatDate(l.dueDate) },
                { key: "outstanding", header: "Owed", align: "right", render: (l) => formatRs(l.outstanding) },
                { key: "fine", header: `Late fine on ${formatDate(asOf)}`, align: "right", render: (l) => (l.fine ? formatRs(l.fine) : "—") },
                { key: "total", header: "Total", align: "right", render: (l) => <b className="tabular-nums">{formatRs(l.total)}</b> },
              ]}
              footer={{ head: "Total owed", total: <b className="tabular-nums">{formatRs(f.total)}</b> }}
            />
            {f.kind === "STUDENT" && f.dueNow < f.total && (
              <p className="m-0 text-small text-ink-muted">
                {formatRs(f.dueNow)} is due by {formatDate(asOf)}; the rest falls due later. Less than the total pays the oldest first.
              </p>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Input label={REF_LABEL[statement.method]} required mono value={reference} onChange={(e) => setReference(e.target.value)} error={tried ? errors.reference : undefined} maxLength={40} disabled={readOnly || !f} />
          <AmountInput label="Amount" required value={shownAmount} onValueChange={setAmount} error={tried ? errors.amount : undefined} disabled={readOnly || !f} help={f && shownAmount !== null && shownAmount < f.total ? "Part payment: the oldest charges first." : undefined} />
          <Input label="Remarks" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Printed on the receipt" maxLength={160} disabled={readOnly || !f} />
          <div className="flex items-end">
            <Button variant="primary" block icon="check" onClick={submit} loading={post.isPending} loadingLabel="Posting…" disabled={readOnly || !f}>
              {shownAmount ? `Post ${formatRs(shownAmount)}` : "Post"}
            </Button>
          </div>
        </div>
        {tried && (errors.date || errors.bank) && <Banner tone="warning">{errors.date ?? errors.bank}</Banner>}
        {err && (
          <Banner
            tone={duplicate ? "warning" : "danger"}
            title={duplicate ? "Already entered?" : "Not posted"}
            actions={
              duplicate ? (
                <Button size="sm" onClick={() => post.mutate(true)} loading={post.isPending}>
                  Post anyway
                </Button>
              ) : undefined
            }
          >
            {err.isNetwork ? "No response from the server. Nothing was saved; try again." : err.message}
          </Banner>
        )}
      </div>
    </Panel>
  );
}

/** Paste several lines from the bank statement (voucher or G.R. number, reference, amount) and post them in one go. */
function PasteBatch({ statement, open, onClose, onPosted }: { statement: Statement; open: boolean; onClose: () => void; onPosted: (p: Posted) => void }) {
  const ctx = useCtx();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Array<{ line: string; ok: boolean; message: string }>>([]);
  const [running, setRunning] = useState(false);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const parts = l.split(/\t|,|;/).map((p) => p.trim());
      return { line: l, key: (parts[0] ?? "").toUpperCase(), reference: parts[1] ?? "", amount: Number((parts[2] ?? "").replace(/[^\d]/g, "")) || 0 };
    });
  const bad = lines.filter((l) => !l.key || !l.reference || l.amount <= 0);
  const run = async () => {
    if (!statement.date) return;
    setRunning(true);
    const out: typeof results = [];
    for (const l of lines) {
      try {
        const receipt = await bankDeskApi.post(ctx, { key: l.key, method: statement.method, bank: statement.bank, reference: l.reference, depositDate: statement.date, amount: l.amount }, newIdempotencyKey());
        onPosted({ receipt, key: l.key, reference: l.reference });
        out.push({ line: l.line, ok: true, message: `${receipt.receiptNo} · ${receipt.studentName} · ${formatRs(receipt.total)}` });
      } catch (e) {
        out.push({ line: l.line, ok: false, message: errorText(e) });
      }
      setResults([...out]);
    }
    setRunning(false);
  };
  const posted = results.filter((r) => r.ok).length;
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Paste from the statement"
      description={`${METHODS.find((m) => m.value === statement.method)?.label} · ${statement.bank || "no bank"} · ${statement.date ? formatDate(statement.date) : "no date"}`}
      footer={
        <>
          <Button onClick={onClose}>{results.length ? "Close" : "Cancel"}</Button>
          <Button variant="primary" icon="check" loading={running} loadingLabel="Posting…" disabled={!statement.date || lines.length === 0 || bad.length > 0 || results.length > 0} onClick={() => void run()}>
            {`Post ${formatCount(lines.length)} ${lines.length === 1 ? "payment" : "payments"}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p className="m-0 text-ink-muted">One payment a line: voucher or G.R. number, reference, amount — separated by commas or tabs (copy three columns from Excel). Each is posted like a single entry; a line that fails is skipped and shown below.</p>
        <Textarea label="Lines" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"KC-FV-2627-000123, 4471023, 11200\nKC-S-5932, 4471024, 5000"} disabled={running || results.length > 0} />
        {!statement.date && <Banner tone="warning">Set the statement date first.</Banner>}
        {bad.length > 0 && <Banner tone="warning" title={`${bad.length} ${bad.length === 1 ? "line needs" : "lines need"} a number, a reference and an amount.`}>{bad[0]!.line}</Banner>}
        {results.length > 0 && (
          <Banner tone={posted === lines.length ? "success" : "warning"} title={`${posted} of ${lines.length} posted.`}>
            <ul className="m-0 grid list-none gap-1 p-0 text-small">
              {results.map((r, i) => (
                <li key={i}>
                  <b>{r.ok ? "Posted" : "Not posted"}</b> · <span className="mtb-mono">{r.line}</span> — {r.message}
                </li>
              ))}
            </ul>
          </Banner>
        )}
      </div>
    </SidePanel>
  );
}

/** The bank & online receipts of a day: entered on it, or deposited on it (to tick off a bank statement). */
function DayList({ batch }: { batch: Posted[] }) {
  const lakh = useLakhFoot();
  const ctx = useCtx();
  const [date, setDate] = useState<IsoDate>(feeToday());
  const [by, setBy] = useState<"entered" | "deposit">("entered");
  const q = useQuery(bankDeskQueries.day(ctx, date, by));
  const d = q.data;
  const columns: Array<Column<BankDeskRow>> = [
    { key: "receiptNo", header: "Receipt", render: (r) => <Link to="/fees/receipts/$receiptNo" params={{ receiptNo: r.receiptNo }} className="mtb-mono text-brand-ink underline-offset-2 hover:underline">{r.receiptNo}</Link> },
    { key: "studentName", header: "Student", render: (r) => <span className="grid"><span>{r.studentName}</span><span className="mtb-mono text-small text-ink-muted">{r.grNo}{r.classSection ? ` · ${r.classSection}` : ""}</span></span> },
    { key: "method", header: "Method", render: (r) => methodLabel(r.method) },
    { key: "bank", header: "Bank", render: (r) => r.bank ?? "—" },
    { key: "reference", header: "Reference", render: (r) => <span className="mtb-mono">{r.reference ?? "—"}</span> },
    { key: "depositDate", header: "Deposited", render: (r) => (r.depositDate ? formatDate(r.depositDate) : "—") },
    { key: "voucherNo", header: "Voucher", render: (r) => <span className="mtb-mono">{r.voucherNo ?? "—"}</span> },
    { key: "enteredBy", header: "Entered", render: (r) => <span className="grid"><span>{r.enteredBy}</span><span className="text-small text-ink-muted">{formatDate(r.enteredOn)} {formatTime(r.postedAt)}</span></span> },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => (
        <span className="grid justify-items-end">
          <b className="tabular-nums">{formatRs(r.amount)}</b>
          {r.status !== "POSTED" && <StatusBadge status={r.status === "CANCELLED" ? "cancelled" : "pending"}>{r.status === "CANCELLED" ? "Cancelled" : "Cancel pending"}</StatusBadge>}
          {r.corrections > 0 && <span className="text-small text-ink-muted">{`Corrected ${r.corrections}×`}</span>}
        </span>
      ),
    },
  ];
  const batchTotal = batch.reduce((s, p) => s + p.receipt.total, 0);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="This batch" icon="listChecks" value={formatRs(batchTotal)} foot={`${formatCount(batch.length)} ${batch.length === 1 ? "payment" : "payments"} entered on this screen`} />
        <StatCard label={by === "entered" ? `Entered ${date === feeToday() ? "today" : formatDate(date)}` : `Deposited ${formatDate(date)}`} icon="building" loading={q.isLoading} value={formatRs(d?.total.amount ?? 0)} foot={lakh(d?.total.amount ?? 0, `${formatCount(d?.total.receipts ?? 0)} bank & online receipts`)} />
        <StatCard label="By you" icon="user" loading={q.isLoading} value={formatRs(d?.mine.amount ?? 0)} foot={`${formatCount(d?.mine.receipts ?? 0)} receipts`} />
        <StatCard
          label="By method"
          icon="receipt"
          loading={q.isLoading}
          value={formatCount(d?.byMethod.length ?? 0)}
          foot={(d?.byMethod ?? []).map((m) => `${m.label} ${formatRs(m.amount)}`).join(" · ") || "Nothing yet"}
        />
      </div>
      {q.isError && <LoadError what="The day's bank receipts" error={q.error} onRetry={() => void q.refetch()} />}
      <Panel
        id="day"
        title="Bank & online receipts"
        description="Every bank deposit, cheque and online transfer posted — from this desk, the counter or online. Tick them off against the statement."
      >
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Segmented aria-label="List by" value={by} onChange={(v) => setBy(v as "entered" | "deposit")} options={[{ value: "entered", label: "Entered on" }, { value: "deposit", label: "Deposited on" }]} />
          <div className="w-48">
            <DatePicker label="Date" value={date} onValueChange={(v) => v && setDate(v)} today={feeToday()} maxDate={feeToday()} />
          </div>
          {(d?.byBank ?? []).length > 0 && <span className="text-small text-ink-muted">{d!.byBank.map((b) => `${b.label} ${formatRs(b.amount)}`).join(" · ")}</span>}
        </div>
        <DataTable
          rowKey="receiptNo"
          rows={d?.rows ?? []}
          loading={q.isLoading}
          columns={ctx.campus === "ALL" ? [{ key: "campus", header: "Campus" }, ...columns] : columns}
          empty={<EmptyState icon="building" title="No bank or online receipts" description={by === "entered" ? "Nothing was entered on this day." : "Nothing deposited on this day has been entered yet."} />}
          footer={d && d.rows.length > 0 ? { receiptNo: "Total", amount: <b className="tabular-nums">{formatRs(d.total.amount)}</b> } : undefined}
        />
      </Panel>
    </>
  );
}

export function BankDeskPage() {
  const ctx = useCtx();
  const readOnly = useReadOnly();
  const queryClient = useQueryClient();
  const [statement, setStatement] = useState<Statement>({ method: "BANK", bank: "", date: feeToday() });
  const [batch, setBatch] = useState<Posted[]>([]);
  const [pasting, setPasting] = useState(false);
  const banks = statement.method === "ONLINE" ? [...WALLETS, ...BANKS] : BANKS;
  const onPosted = (p: Posted) => {
    setBatch((b) => [p, ...b]);
    void queryClient.invalidateQueries({ queryKey: ["fees"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  return (
    <RequirePermission permission="fees.bank" page="the bank desk">
      <Page>
        <PageHeader
          title="Bank desk"
          actions={
            ctx.campus !== "ALL" && !readOnly ? (
              <Button icon="upload" onClick={() => setPasting(true)}>
                Paste from statement
              </Button>
            ) : undefined
          }
        />
        <FeesNav />
        {ctx.campus === "ALL" ? (
          <Banner tone="info" title="Viewing all campuses.">
            The list below covers every campus. Choose one campus to enter payments.
          </Banner>
        ) : (
          <>
            <Panel id="statement" title="Bank statement" description="Set once for the statement you are entering; every payment below uses it. Cash is taken at the cash counter.">
              <div className="grid gap-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,14rem)] md:items-end">
                <div className="grid gap-1">
                  <span className="mtb-label">Paid by</span>
                  <Segmented aria-label="Payment method" value={statement.method} onChange={(v) => setStatement({ ...statement, method: v as DeskMethod })} options={METHODS} />
                </div>
                <Select
                  label={statement.method === "ONLINE" ? "Bank or wallet" : "Bank"}
                  required={statement.method !== "ONLINE"}
                  value={statement.bank}
                  onChange={(e) => setStatement({ ...statement, bank: e.target.value })}
                  options={[{ value: "", label: "Choose…" }, ...banks]}
                  disabled={readOnly}
                />
                <DatePicker label={DATE_LABEL[statement.method]} required value={statement.date} onValueChange={(v) => setStatement({ ...statement, date: v })} today={feeToday()} maxDate={feeToday()} disabled={readOnly} />
              </div>
              <p className="m-0 mt-3 text-small text-ink-muted">The late fine is worked out on this date, so a parent who paid at the bank on time pays no fine for the days the slip took to reach the office.</p>
            </Panel>
            <EntryCard statement={statement} onPosted={onPosted} readOnly={readOnly} />
            {batch.length > 0 && (
              <Panel id="batch" title="Entered on this screen" description="Newest first. Open a receipt to print it or correct its details.">
                <KeyValue
                  items={batch.slice(0, 8).map((p): [string, ReactNode] => [
                    `${p.receipt.receiptNo} · ${p.reference}`,
                    <Link to="/fees/receipts/$receiptNo" params={{ receiptNo: p.receipt.receiptNo }} className="text-brand-ink underline-offset-2 hover:underline">{`${p.receipt.studentName} (${p.receipt.grNo}) · ${formatRs(p.receipt.total)}`}</Link>,
                  ])}
                />
              </Panel>
            )}
            <PasteBatch statement={statement} open={pasting} onClose={() => setPasting(false)} onPosted={onPosted} />
          </>
        )}
        <DayList batch={batch} />
        {readOnly && <Banner tone="neutral">Payments can't be entered in a past session. Switch to the current session.</Banner>}
      </Page>
    </RequirePermission>
  );
}
