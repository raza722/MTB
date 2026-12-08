import { CHANNEL_METHODS, COUNTER_PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@mtb/api";
import { formatRs } from "@mtb/domain";
import { AmountInput, Button, DatePicker, Input, Select, StatusBadge, Switch } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, type RefObject } from "react";
import { useCan } from "../../../app/session";
import { BANKS } from "../schemas";
import { allocate, type FeeCounterState } from "./useFeeCounter";
import "./counter.css";

/** The exact amount, then the next round figures a parent is likely to hand over: Rs 11,280 → 11,500, 12,000, 15,000. */
function quickAmounts(due: number): number[] {
  if (due <= 0) return [];
  const up = (step: number) => Math.ceil(due / step) * step;
  return [...new Set([due, up(500), up(1000), up(5000)])];
}

/**
 * The payment box, always in view beside the charges (design of 20-Nov-2026): the amount to pay in large figures, the
 * method as four buttons, then only that method's fields (all required), who paid, and Review.
 */
export function PaymentPanel({ state, today, onReview, readOnly, firstFieldRef }: { state: FeeCounterState; today: string; onReview: () => void; readOnly: boolean; firstFieldRef: RefObject<HTMLInputElement | null> }) {
  const { payment: p, setPayment, errors } = state;
  const set = (patch: Partial<typeof p>) => setPayment({ ...p, ...patch });
  // Requirements Revision #01 (R2c): the methods of the user's money channels. A role with one channel (cash desk or
  // bank desk) sees only its methods; with both, or neither (as before), all four. The server checks too.
  const cash = useCan("fees.cash");
  const bank = useCan("fees.bank");
  const methods = cash || bank ? COUNTER_PAYMENT_METHODS.filter((m) => (m === "CASH" ? cash : CHANNEL_METHODS.bank.includes(m) && bank)) : COUNTER_PAYMENT_METHODS;
  const first = methods[0] ?? "CASH";
  useEffect(() => {
    if (!methods.includes(p.method)) setPayment({ ...p, method: first });
  }, [p.method, first]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = p.method === "CASH" && p.received !== null ? p.received - state.payNow : null;
  const nothing = state.chosen.length === 0;

  return (
    <aside className="mtb-card sticky top-16 grid max-h-[calc(100vh-5rem)] overflow-y-auto" aria-label="Payment">
      <div className="fee-pay-hero">
        <span className="flex items-baseline justify-between gap-2">
          <span className="mtb-label fee-pay-hero-label">{state.partial ? "Paying now" : "To pay now"}</span>
          <span className="text-small tabular-nums">
            {nothing ? "Nothing selected" : `Fees (${state.chosen.length}) ${formatRs(state.fees)}${state.fines ? ` + late fines ${formatRs(state.fines)}` : ""}`}
          </span>
        </span>
        <b className="fee-pay-total">{formatRs(state.payNow)}</b>
        {state.partial && !nothing && <span className="text-small tabular-nums">of {formatRs(state.total)} selected</span>}
      </div>

      <div className="grid gap-4 p-5">
        <fieldset className="m-0 grid gap-2 border-0 p-0" disabled={readOnly}>
          <legend className="mtb-label mb-2">Payment method</legend>
          <div className="grid grid-cols-2 gap-2">
            {methods.map((m) => (
              <button key={m} type="button" className="fee-method" aria-pressed={p.method === m} onClick={() => set({ method: m })}>
                {PAYMENT_METHOD_LABEL[m]}
              </button>
            ))}
          </div>
          {bank && <p className="m-0 text-small text-ink-muted">Bank slips, cheques and transfers from the bank statement: <Link to="/fees/bank-desk" className="text-brand-ink underline-offset-2 hover:underline">Bank desk</Link>.</p>}
          {cash && !bank && <p className="m-0 text-small text-ink-muted">Your role takes cash. Bank deposits, cheques and transfers are entered on the bank desk.</p>}
        </fieldset>

        <div className="grid gap-3">
          {p.method === "CASH" && (
            <>
              <AmountInput ref={firstFieldRef} label="Amount received" required size="lg" value={p.received} onValueChange={(v) => set({ received: v })} error={errors.received} disabled={readOnly} />
              {!readOnly && !nothing && (
                <div className="flex flex-wrap gap-1.5" aria-label="Quick amounts">
                  {quickAmounts(state.payNow).map((v, i) => (
                    <button key={v} type="button" className="fee-quick" onClick={() => set({ received: v })}>
                      {i === 0 ? `Exact · ${formatRs(v)}` : formatRs(v)}
                    </button>
                  ))}
                </div>
              )}
              <div className={change !== null && change < 0 ? "fee-change is-short" : "fee-change"}>
                <span>{change !== null && change < 0 ? "Short by" : "Change to return"}</span>
                <b>{change === null ? "—" : formatRs(Math.abs(change))}</b>
              </div>
            </>
          )}
          {p.method === "BANK" && (
            <>
              <Select label="Bank" required value={p.bank} onChange={(e) => set({ bank: e.target.value })} error={errors.bank} options={[{ value: "", label: "Choose…" }, ...BANKS]} />
              <Input ref={firstFieldRef} label="Slip number" required value={p.slipNo} onChange={(e) => set({ slipNo: e.target.value })} error={errors.slipNo} mono />
              <DatePicker label="Deposit date" required value={p.depositDate} onValueChange={(v) => set({ depositDate: v })} error={errors.depositDate} today={today} maxDate={today} />
            </>
          )}
          {p.method === "CHEQUE" && (
            <>
              <Input ref={firstFieldRef} label="Cheque number" required value={p.chequeNo} onChange={(e) => set({ chequeNo: e.target.value })} error={errors.chequeNo} mono inputMode="numeric" />
              <Select label="Bank" required value={p.chequeBank} onChange={(e) => set({ chequeBank: e.target.value })} error={errors.chequeBank} options={[{ value: "", label: "Choose…" }, ...BANKS]} />
              <DatePicker label="Cheque date" required value={p.chequeDate} onValueChange={(v) => set({ chequeDate: v })} error={errors.chequeDate} today={today} />
            </>
          )}
          {p.method === "ONLINE" && <Input ref={firstFieldRef} label="Transaction ID" required value={p.transactionId} onChange={(e) => set({ transactionId: e.target.value })} error={errors.transactionId} mono help="From the Raast or bank app confirmation." />}
        </div>

        <div className="grid gap-2 rounded-md border border-dashed border-border-strong p-3">
          <div className="flex items-center justify-between gap-2">
            <Switch label="Part payment" checked={state.partial} disabled={nothing || readOnly} onChange={(e) => state.setPartial(e.target.checked)} />
            <StatusBadge status="neutral" dot={false}>
              Not yet decided
            </StatusBadge>
          </div>
          {state.partial && (
            <>
              <AmountInput label="Amount being paid" value={state.partialAmount} onValueChange={state.setPartialAmount} error={state.partialError} />
              {state.partialAmount !== null && state.partialAmount > 0 && state.partialAmount <= state.total && (
                <ul className="m-0 grid list-none gap-1 p-0 text-small" aria-label="What this payment covers">
                  {allocate(state.chosen, state.partialAmount).map(({ line, applied, status }) => (
                    <li key={line.charge.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{line.charge.head}</span>
                      <StatusBadge status={status === "full" ? "paid" : status === "part" ? "unpaid" : "neutral"} dot={status !== "none"}>
                        {status === "full" ? "Fully paid" : status === "part" ? `${formatRs(applied)} of ${formatRs(line.lineTotal)}` : "Not covered"}
                      </StatusBadge>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-border pt-1 font-medium tabular-nums">
                    <span>Remaining after this payment</span>
                    <span>{formatRs(state.total - state.partialAmount)}</span>
                  </li>
                </ul>
              )}
            </>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 min-[1100px]:grid-cols-1 min-[1400px]:grid-cols-2">
          <Input label="Paid by" value={state.paidBy} onChange={(e) => state.setPaidBy(e.target.value)} placeholder={state.guardianName || "Guardian"} help="Empty = the guardian on record." error={errors.paidBy} disabled={readOnly} maxLength={60} />
          <Input label="Remarks" value={state.note} onChange={(e) => state.setNote(e.target.value)} placeholder="Printed on the receipt" error={errors.note} disabled={readOnly} maxLength={160} />
        </div>

        <Button variant="primary" size="lg" block disabled={nothing || readOnly} onClick={onReview} iconRight="arrowRight">
          {nothing ? "Select charges to pay" : `Review · ${formatRs(state.payNow)}`}
        </Button>
        {readOnly && <p className="m-0 text-small text-ink-muted">Fees can't be collected in a past session.</p>}
      </div>
    </aside>
  );
}
