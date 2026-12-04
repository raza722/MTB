import type { IsoDate, IsoDateTime, LateFinePolicy, Rupees } from "@mtb/domain";
import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "./client";
import { ctxKey, ctxQuery, type CampusCode, type CampusScope, type Ctx } from "./context";
import type { StudentSummary } from "./students";

export interface Charge {
  id: string;
  grNo: string;
  session: number;
  /** "Tuition fee – Oct 2026" */
  head: string;
  kind: "FEE" | "LATE_FINE";
  amount: Rupees;
  dueDate: IsoDate;
  status: "OPEN" | "SETTLED" | "CANCELLED";
  /** Campus the charge is owed at; a transferred student's old dues stay with the campus that raised them (06 D11). */
  campus?: CampusCode;
  /** Paid so far (partial-payment variant). */
  settledAmount: Rupees;
  /** One-off charge added by the office: head code ("READMISSION") and the reason given. */
  headCode?: string;
  note?: string;
  addedBy?: string;
  addedAt?: IsoDateTime;
  /** A request to cancel this unpaid charge; the principal decides. */
  cancelRequest?: ChargeCancelRequest;
}

export interface ChargeCancelRequest {
  id: string;
  reason: string;
  requestedBy: string;
  requestedAt: IsoDateTime;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy?: string;
  decidedAt?: IsoDateTime;
}

/** Put a one-off charge of any fee head on one student's ledger. */
export interface AddChargeRequest {
  /** Fee head code ("READMISSION", "SUBJECT_CHANGE" …). */
  head: string;
  /** Whole rupees, the total before any split. */
  amount: Rupees;
  /** Due date of the first (or only) part. */
  dueDate: IsoDate;
  /** Why it is charged; shown on the ledger. */
  note: string;
  /** Split into this many monthly parts (whole rupees; the last part takes the remainder). */
  installments?: number;
}

/** Splits a total into n whole-rupee parts; the last part takes the remainder so they add up exactly. */
export function splitRupees(total: Rupees, n: number): Rupees[] {
  const parts = Math.max(1, Math.floor(n));
  const each = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => (i === parts - 1 ? total - each * (parts - 1) : each));
}

/** One open charge's late fine today, as the server works it out. */
export interface CounterFine {
  /** Charge id. */
  id: string;
  /** Still to raise today (gross for the fined days, less what was raised or waived before). */
  fine: Rupees;
  /** Days that attract a fine (after grace and, for a charge from the old system, from the campus's cut-over). */
  chargeableDays: number;
  daysOverdue: number;
  ratePerDay: Rupees;
  /** Late fine already raised on this charge (by an earlier receipt). */
  raised: Rupees;
  /** False when the rule does not fine this fee head (e.g. tuition only). */
  fined: boolean;
}

/**
 * A student's attendance this session, for the fee screens (change request 03-Dec-2026): below `line` (80%) the fee
 * counter and the fee card show an alert, so a running scholarship or concession can be reviewed.
 */
export interface FeeAttendanceAlert {
  /** Present + late of the days marked, one decimal. Days without school, prep leave and off days are never counted. */
  percent: number;
  attended: number;
  marked: number;
  /** The least attendance a concession needs (setting attendance.concessionPercent). */
  line: number;
  below: boolean;
  /** The student's concessions running today. */
  concessions: Array<{ id: string; type: string; pct: number }>;
}

export interface CounterData {
  student: StudentSummary;
  /** Open charges, oldest first, including ones not yet due. */
  charges: Charge[];
  /** Server's rule; the browser uses it only for the live preview. */
  policy: LateFinePolicy;
  /** Each open charge's late fine today by the server's rule (the fine the receipt raises): fee heads the rule leaves
   *  out, the cut-over for charges from the old system and fines already raised are taken into account. */
  fines?: CounterFine[];
  today: IsoDate;
  /** Set when the student is no longer enrolled (left, struck off, expelled, passed out): collect outstanding dues only. */
  left?: { on: IsoDate; reason: string; status?: "LEFT" | "STRUCK_OFF" | "EXPELLED" | "PASSED_OUT" };
  /** Open dues the student still owes at another campus (collected there; the ledger lists them). Omitted when none. */
  otherCampusDues?: Rupees;
  /** Omitted when nothing is marked yet or the student has left. */
  attendance?: FeeAttendanceAlert;
}

/** How a parent pays at the counter. */
export type CounterPaymentMethod =
  | { method: "CASH"; received: Rupees }
  | { method: "BANK"; bank: string; slipNo: string; depositDate: IsoDate }
  | { method: "CHEQUE"; chequeNo: string; bank: string; chequeDate: IsoDate }
  | { method: "ONLINE"; transactionId: string; /** Bank or wallet the transfer came through (bank desk, online payments). */ bank?: string; transferDate?: IsoDate };

/**
 * How a receipt was paid. Besides the counter methods: SALARY, a child's fee deducted from a staff salary by payroll
 * (month "2026-11"), and LEGACY, a receipt migrated from the old system, which did not record how the parent paid.
 */
export type PaymentMethod = CounterPaymentMethod | { method: "SALARY"; month: string } | { method: "LEGACY" };

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod["method"], string> = {
  CASH: "Cash",
  BANK: "Bank deposit",
  CHEQUE: "Cheque",
  ONLINE: "Online transfer / Raast",
  SALARY: "Salary deduction",
  LEGACY: "Old system",
};

/** The methods a cashier takes at the counter, in the order the counter offers them. */
export const COUNTER_PAYMENT_METHODS: Array<CounterPaymentMethod["method"]> = ["CASH", "BANK", "CHEQUE", "ONLINE"];

export interface PostReceiptRequest {
  grNo: string;
  campus: CampusCode;
  session: number;
  chargeIds: string[];
  /** Partial-payment variant only ("not yet decided"). Omit to pay the selected charges in full. */
  amount?: Rupees;
  payment: CounterPaymentMethod;
  /** Who paid at the counter (defaults to the guardian). */
  paidBy?: string;
  /** Remarks printed on the receipt. */
  note?: string;
}

export interface ReceiptLine {
  chargeId: string;
  head: string;
  dueDate: IsoDate;
  amount: Rupees;
  daysOverdue: number;
  lateFine: Rupees;
  lineTotal: Rupees;
  /** What this receipt paid towards the line (equals lineTotal unless partially paid). */
  applied: Rupees;
}

export type CancelReason = "WRONG_STUDENT" | "WRONG_AMOUNT" | "DUPLICATE_PAYMENT" | "CHEQUE_BOUNCED" | "OTHER";

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  WRONG_STUDENT: "Wrong student",
  WRONG_AMOUNT: "Wrong amount",
  DUPLICATE_PAYMENT: "Duplicate payment",
  CHEQUE_BOUNCED: "Cheque bounced",
  OTHER: "Other",
};

export interface Cancellation {
  /** "KC-CN-2627-000012". Missing (or empty) for a cancellation migrated from the old system, which numbered none. */
  cnNo?: string;
  receiptNo: string;
  reason: CancelReason;
  note: string;
  requestedBy: string;
  requestedAt: IsoDateTime;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy?: string;
  decidedAt?: IsoDateTime;
}

export interface Receipt {
  receiptNo: string;
  campus: CampusCode;
  campusName: string;
  campusAddress: string;
  session: number;
  grNo: string;
  studentName: string;
  studentNameUr?: string;
  relation: "s/o" | "d/o";
  father: string;
  classSection: string;
  cashier: string;
  postedAt: IsoDateTime;
  lines: ReceiptLine[];
  total: Rupees;
  amountInWords: string;
  payment: PaymentMethod & { change?: Rupees };
  status: "POSTED" | "CANCEL_PENDING" | "CANCELLED";
  cancellation?: Cancellation;
  /** 0 until the original is printed; later prints are marked DUPLICATE. */
  printCount: number;
  /** Who paid at the counter, when it was not the guardian on record. */
  paidBy?: string;
  /** Remarks typed by the cashier. */
  note?: string;
  /** The campus's receipt notes from Setup → Campus settings (fee not refundable …), printed at the foot. */
  policyNotes?: string[];
  /** Corrections of the details that are not money (bank, reference, date, method, remarks), newest first. */
  corrections?: ReceiptCorrection[];
}

/** One correction of a posted receipt's details (Requirements Revision #01, R2f). Money never changes here. */
export interface ReceiptCorrection {
  id: string;
  at: IsoDateTime;
  by: string;
  reason: string;
  /** "Reference: KC-123 → KC-124", one line per field. */
  changes: string[];
}

/**
 * Correct a posted receipt's details. A field left out keeps its value. Bank receipts: method (BANK / CHEQUE / ONLINE),
 * bank, reference (slip, cheque no. or transaction ID), deposit date. Cash receipts: paidBy and note only.
 */
export interface ReceiptCorrectionRequest {
  reason: string;
  /** How many corrections the caller saw (`corrections.length`); a newer one answers 409 CONCURRENCY. */
  corrections: number;
  method?: "BANK" | "CHEQUE" | "ONLINE";
  bank?: string;
  reference?: string;
  depositDate?: IsoDate | null;
  paidBy?: string;
  note?: string;
}

/** The two money channels (R2c): cash = counter cash, salary deductions and old-system receipts; bank = bank deposits,
 *  cheques and online transfers. Reports take `channel=cash|bank|all` (all = both with each side's subtotal). */
export type FeeChannel = "cash" | "bank" | "all";

export const FEE_CHANNEL_LABEL: Record<FeeChannel, string> = { cash: "Cash", bank: "Bank & online", all: "Both" };

/** The counter methods of each channel. */
export const CHANNEL_METHODS: Record<"cash" | "bank", Array<CounterPaymentMethod["method"]>> = { cash: ["CASH"], bank: ["BANK", "CHEQUE", "ONLINE"] };

/** Bank desk: a voucher or student found, with what is owed on the deposit date. */
export interface BankDeskFind {
  kind: "VOUCHER" | "STUDENT";
  key: string;
  asOf: IsoDate;
  voucherNo?: string;
  voucherStatus?: "ISSUED" | "OVERDUE" | "PART_PAID" | "PAID" | "CANCELLED";
  voucherAmount?: Rupees;
  voucherDueDate?: IsoDate;
  /** "2026-11" */
  voucherMonth?: string;
  student: { grNo: string; name: string; father: string; classSection: string; campus: CampusCode };
  lines: Array<{ chargeId: string; head: string; dueDate: IsoDate; outstanding: Rupees; fine: Rupees; total: Rupees; due: boolean }>;
  /** Everything open on the voucher (or the student), late fine on the deposit date included. */
  total: Rupees;
  /** The part due on or before the deposit date. */
  dueNow: Rupees;
}

/** Bank desk: one payment from the bank statement. Less than owed is a part payment (oldest first). */
export interface BankDeskEntry {
  /** A voucher number or a G.R. number. */
  key: string;
  method: "BANK" | "CHEQUE" | "ONLINE";
  bank: string;
  /** Slip number, cheque number or transaction ID. */
  reference: string;
  /** Deposit, cheque or transfer date (the statement day); the late fine is worked out on it. */
  depositDate: IsoDate;
  amount: Rupees;
  paidBy?: string;
  note?: string;
  /** Post even though the reference is already on a receipt (409 DUPLICATE_REFERENCE otherwise). */
  allowDuplicate?: boolean;
}

export interface BankDeskRow {
  receiptNo: string;
  postedAt: IsoDateTime;
  campus: CampusCode;
  enteredOn: IsoDate;
  enteredBy: string;
  grNo: string;
  studentName: string;
  classSection: string;
  method: "BANK" | "CHEQUE" | "ONLINE";
  bank?: string;
  reference?: string;
  depositDate?: IsoDate;
  voucherNo?: string;
  amount: Rupees;
  fine: Rupees;
  status: "POSTED" | "CANCEL_PENDING" | "CANCELLED";
  corrections: number;
  /** Entered by the signed-in user. */
  mine: boolean;
}

/** Bank desk: the bank & online receipts entered (by=entered) or deposited (by=deposit) on a day. */
export interface BankDeskDay {
  campus: CampusScope;
  date: IsoDate;
  by: "entered" | "deposit";
  total: { receipts: number; amount: Rupees };
  mine: { receipts: number; amount: Rupees };
  byMethod: Array<{ key: string; label: string; receipts: number; amount: Rupees }>;
  byBank: Array<{ key: string; label: string; receipts: number; amount: Rupees }>;
  rows: BankDeskRow[];
}

export const bankDeskApi = {
  find: (ctx: Ctx, key: string, asOf: IsoDate) => apiFetch<BankDeskFind>("/fees/bank-desk/find", { query: { ...ctxQuery(ctx), key, asOf } }),
  post: (ctx: Ctx, body: BankDeskEntry, idempotencyKey: string) => apiFetch<Receipt>("/fees/bank-desk/receipts", { method: "POST", query: ctxQuery(ctx), body, idempotencyKey }),
  day: (ctx: Ctx, date: IsoDate, by: "entered" | "deposit" = "entered") => apiFetch<BankDeskDay>("/fees/bank-desk/day", { query: { ...ctxQuery(ctx), date, by } }),
};

export const bankDeskQueries = {
  find: (ctx: Ctx, key: string, asOf: IsoDate) =>
    queryOptions({ queryKey: ["fees", ...ctxKey(ctx), "bank-desk", "find", key, asOf], queryFn: () => bankDeskApi.find(ctx, key, asOf), enabled: key.trim() !== "", retry: false }),
  day: (ctx: Ctx, date: IsoDate, by: "entered" | "deposit" = "entered") =>
    queryOptions({ queryKey: ["fees", ...ctxKey(ctx), "bank-desk", "day", date, by], queryFn: () => bankDeskApi.day(ctx, date, by) }),
};

/** UNAPPLIED: the part of a salary deduction (payroll child fee) that was more than what was due; it stays on the account. */
export type LedgerDocType = "CHARGE" | "LATE_FINE" | "RECEIPT" | "CANCELLATION" | "UNAPPLIED";

export interface LedgerEntry {
  id: string;
  date: IsoDate;
  docType: LedgerDocType;
  docNo?: string;
  description: string;
  charge: Rupees;
  payment: Rupees;
  /** Running balance after this entry. Calculated, never typed. */
  balance: Rupees;
  chargeId?: string;
  receiptNo?: string;
  /** Receipts: the charges this receipt paid. */
  allocations?: Array<{ chargeId: string; head: string; amount: Rupees }>;
  /** Charges: the receipts that covered it. */
  coveredBy?: Array<{ receiptNo: string; amount: Rupees }>;
  cancelled?: boolean;
  /** Charges: paid, part paid or still payable (from the receipts that covered it). */
  settled?: "PAID" | "PART_PAID" | "PAYABLE";
  /** Charges: the day the last receipt covering it was posted. */
  paidOn?: IsoDate;
  /** Charges: still to pay on it. */
  due?: Rupees;
  /** Charges: due date (the entry's date is the due date too). */
  dueDate?: IsoDate;
  /** Charges: added by hand at the office (a one-off charge), so it can be cancelled with approval. */
  oneOff?: boolean;
  /** Charges: a cancellation waiting for the principal. */
  cancelPending?: boolean;
  /** Charges: campus the charge is owed at (a transferred student's old dues). */
  campus?: CampusCode;
}

export interface Ledger {
  grNo: string;
  session: number;
  entries: LedgerEntry[];
  balance: Rupees;
  /** Overdue part of the balance. */
  arrears: Rupees;
  /** Omitted when nothing is marked yet or the student has left. */
  attendance?: FeeAttendanceAlert;
}

export const feesApi = {
  counter: (ctx: Ctx, grNo: string) => apiFetch<CounterData>(`/fees/students/${encodeURIComponent(grNo)}/charges`, { query: { session: ctx.session } }),
  postReceipt: (body: PostReceiptRequest, idempotencyKey: string) => apiFetch<Receipt>("/fees/receipts", { method: "POST", body, idempotencyKey }),
  receipt: (receiptNo: string) => apiFetch<Receipt>(`/fees/receipts/${encodeURIComponent(receiptNo)}`),
  markPrinted: (receiptNo: string) => apiFetch<{ printCount: number }>(`/fees/receipts/${encodeURIComponent(receiptNo)}/print`, { method: "POST" }),
  smsReceipt: (receiptNo: string) => apiFetch<{ status: "QUEUED"; to: string }>(`/fees/receipts/${encodeURIComponent(receiptNo)}/sms`, { method: "POST" }),
  requestCancellation: (receiptNo: string, body: { reason: CancelReason; note: string }, idempotencyKey: string) =>
    apiFetch<Cancellation>(`/fees/receipts/${encodeURIComponent(receiptNo)}/cancel`, { method: "POST", body, idempotencyKey }),
  /** Correct the details that are not money; kept in the receipt's `corrections` (R2f). */
  correctReceipt: (receiptNo: string, body: ReceiptCorrectionRequest) => apiFetch<Receipt>(`/fees/receipts/${encodeURIComponent(receiptNo)}/correct`, { method: "POST", body }),
  ledger: (grNo: string, session: number | "ALL") => apiFetch<Ledger>(`/fees/students/${encodeURIComponent(grNo)}/ledger`, { query: { session } }),
  /** One-off charge (or a split into parts) on one student's ledger. */
  addCharge: (grNo: string, body: AddChargeRequest, idempotencyKey: string) =>
    apiFetch<{ charges: Charge[] }>(`/fees/students/${encodeURIComponent(grNo)}/charges`, { method: "POST", body, idempotencyKey }),
  /** Ask to cancel an unpaid charge; the principal approves it like a receipt cancellation. */
  cancelCharge: (chargeId: string, body: { reason: string }, idempotencyKey: string) =>
    apiFetch<Charge>(`/fees/charges/${encodeURIComponent(chargeId)}/cancel`, { method: "POST", body, idempotencyKey }),
};

export const feesQueries = {
  counter: (ctx: Ctx, grNo: string) => queryOptions({ queryKey: ["fees", ...ctxKey(ctx), "counter", grNo], queryFn: () => feesApi.counter(ctx, grNo), enabled: grNo !== "" }),
  receipt: (receiptNo: string) => queryOptions({ queryKey: ["fees", "receipt", receiptNo], queryFn: () => feesApi.receipt(receiptNo) }),
  ledger: (grNo: string, session: number | "ALL") => queryOptions({ queryKey: ["fees", "ledger", grNo, session], queryFn: () => feesApi.ledger(grNo, session) }),
};
