// Requirements Revision #01 (R2f, 30-Nov-2026): correct a posted receipt's details that are not money — the bank, the
// reference, the deposit date, the method between bank deposit, cheque and online transfer, who paid and the remarks —
// with a reason. Every correction is kept and shown on the receipt (who, when, what changed). The amount, the student
// and the charges change only by cancelling the receipt (approval) and posting it again.
import { ApiError, feesApi, type Receipt, type ReceiptCorrectionRequest } from "@mtb/api";
import { formatDateTime, formatRs, type IsoDate } from "@mtb/domain";
import { Banner, Button, DatePicker, Input, Segmented, Select, SidePanel, Textarea, useToast } from "@mtb/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BANKS } from "../schemas";
import { feeToday, useCanAny } from "../shared";

type BankMethod = "BANK" | "CHEQUE" | "ONLINE";
const BANK_METHODS: Array<{ value: BankMethod; label: string }> = [
  { value: "BANK", label: "Bank deposit" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "ONLINE", label: "Online transfer" },
];
const WALLETS = ["Raast", "JazzCash", "Easypaisa"];

/** The receipt's current details as the form starts them. */
function current(r: Receipt) {
  const p = r.payment;
  if (p.method === "BANK") return { method: "BANK" as BankMethod, bank: p.bank, reference: p.slipNo, date: p.depositDate as IsoDate | null };
  if (p.method === "CHEQUE") return { method: "CHEQUE" as BankMethod, bank: p.bank, reference: p.chequeNo, date: p.chequeDate as IsoDate | null };
  if (p.method === "ONLINE") return { method: "ONLINE" as BankMethod, bank: p.bank ?? "", reference: p.transactionId, date: (p.transferDate ?? null) as IsoDate | null };
  return null;
}

/** True when the signed-in user may correct this receipt here (the server checks too). */
export function useCanCorrect(r: Receipt | undefined): boolean {
  const bank = useCanAny(["fees.bank", "fees.setup"]);
  const cash = useCanAny(["fees.cash", "fees.setup"]);
  if (!r || r.status !== "POSTED") return false;
  if (r.payment.method === "CASH") return cash;
  return ["BANK", "CHEQUE", "ONLINE"].includes(r.payment.method) && bank;
}

export function CorrectReceiptPanel({ receipt, open, onClose }: { receipt: Receipt; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const start = current(receipt);
  const [method, setMethod] = useState<BankMethod>(start?.method ?? "BANK");
  const [bank, setBank] = useState(start?.bank ?? "");
  const [reference, setReference] = useState(start?.reference ?? "");
  const [date, setDate] = useState<IsoDate | null>(start?.date ?? null);
  const [paidBy, setPaidBy] = useState(receipt.paidBy ?? "");
  const [note, setNote] = useState(receipt.note ?? "");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const banks = [...new Set([...(method === "ONLINE" ? WALLETS : []), ...BANKS, ...(bank ? [bank] : [])])];
  const save = useMutation({
    mutationFn: () => {
      const body: ReceiptCorrectionRequest = { reason: reason.trim(), corrections: receipt.corrections?.length ?? 0, paidBy: paidBy.trim(), note: note.trim() };
      if (start) Object.assign(body, { method, bank: bank.trim(), reference: reference.trim(), depositDate: date });
      return feesApi.correctReceipt(receipt.receiptNo, body);
    },
    onSuccess: (r) => {
      toast({ title: `Receipt ${r.receiptNo} corrected`, message: (r.corrections?.[0]?.changes ?? []).join(" · ") });
      queryClient.setQueryData(["fees", "receipt", receipt.receiptNo], r);
      void queryClient.invalidateQueries({ queryKey: ["fees"] });
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  const fieldError = (f: string) => (err?.field === f ? err.message : undefined);
  const submit = () => {
    setTried(true);
    if (reason.trim()) save.mutate();
  };
  const dateLabel = method === "BANK" ? "Deposit date" : method === "CHEQUE" ? "Cheque date" : "Transfer date";
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Correct receipt details"
      description={`${receipt.receiptNo} · ${receipt.studentName} · ${formatRs(receipt.total)}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" onClick={submit} loading={save.isPending} loadingLabel="Saving…">
            Save correction
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Banner tone="info">
          Only details that are not money change here; the receipt keeps a record of who changed what and why. A wrong amount, student or charge needs a cancellation (approval) and a new receipt.
        </Banner>
        {start ? (
          <>
            <div className="grid gap-1">
              <span className="mtb-label">Paid by</span>
              <Segmented aria-label="Payment method" value={method} onChange={(v) => setMethod(v as BankMethod)} options={BANK_METHODS} />
            </div>
            <Select label={method === "ONLINE" ? "Bank or wallet" : "Bank"} required={method !== "ONLINE"} value={bank} onChange={(e) => setBank(e.target.value)} options={[{ value: "", label: "Choose…" }, ...banks]} error={fieldError("bank")} />
            <Input label={method === "BANK" ? "Slip number" : method === "CHEQUE" ? "Cheque number" : "Transaction ID"} required mono value={reference} onChange={(e) => setReference(e.target.value)} maxLength={40} error={fieldError("reference")} />
            <DatePicker label={dateLabel} required={method !== "ONLINE"} value={date} onValueChange={setDate} today={feeToday()} maxDate={feeToday()} error={fieldError("depositDate")} />
          </>
        ) : (
          <p className="m-0 text-small text-ink-muted">A cash receipt keeps its method. Who paid and the remarks can be corrected.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Paid by" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} placeholder="Empty = the guardian" maxLength={60} error={fieldError("paidBy")} />
          <Input label="Remarks" value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} error={fieldError("note")} />
        </div>
        <Textarea
          label="Reason"
          required
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="For example: slip number typed wrong; the bank statement shows 4471023."
          error={tried && !reason.trim() ? "Say why the details are corrected." : fieldError("reason")}
        />
        {err && !err.field && <Banner tone="danger">{err.isNetwork ? "No response from the server; nothing was changed. Try again." : err.message}</Banner>}
      </div>
    </SidePanel>
  );
}

/** The corrections kept on a receipt: who, when, why and what changed. */
export function ReceiptCorrections({ receipt }: { receipt: Receipt }) {
  const list = receipt.corrections ?? [];
  if (list.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h3 className="m-0 text-body-strong">Corrections</h3>
      <ul className="m-0 grid list-none gap-2 p-0 text-small">
        {list.map((c) => (
          <li key={c.id} className="grid gap-0.5 rounded-md border border-border px-3 py-2">
            <span className="font-medium">
              {c.by} · {formatDateTime(c.at)}
            </span>
            <span className="text-ink-muted">Reason: {c.reason}</span>
            {c.changes.map((x) => (
              <span key={x} className="mtb-mono">
                {x}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
