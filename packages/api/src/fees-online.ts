/**
 * Online fee payments (Requirements Revision #01, R4): parents pay a fee voucher from home through a bank (Askari
 * bill payment, 1Bill) or a hosted checkout (JazzCash style). Every channel is off until a super admin switches it on
 * and the bank's keys are on the server; the test simulator is on only while the API runs with ONLINE_PAY_SIMULATOR=1.
 * Each payment becomes a normal receipt (method ONLINE, the bank's transaction reference on it).
 *
 * Staff: Fees > Online payments (Bank desk `fees.bank` or Fee setup `fees.setup`; channel settings: super admin).
 * Portal: the fees page's "Pay from home" panel.
 */
import type { IsoDate, IsoDateTime, Rupees } from "@mtb/domain";
import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "./client";
import { ctxKey, ctxQuery, type CampusCode, type Ctx } from "./context";

export type OnlineChannelCode = "ASKARI" | "JAZZCASH" | "ONEBILL" | "SIMULATOR";
/** BILL: the bank asks for the bill and reports the payment. CHECKOUT: "Pay now" opens the gateway's page. */
export type OnlineChannelKind = "BILL" | "CHECKOUT";
/** RECEIVED: receipt made · MATCHED: the bank's file agrees · MISMATCH: no receipt, or the file shows another amount · REVERSED: the bank reversed it. */
export type OnlinePaymentStatus = "RECEIVED" | "MATCHED" | "MISMATCH" | "REVERSED";

export const ONLINE_STATUS_LABEL: Record<OnlinePaymentStatus, string> = {
  RECEIVED: "Received",
  MATCHED: "Matched",
  MISMATCH: "Mismatch",
  REVERSED: "Reversed",
};

export interface OnlinePayment {
  id: string;
  channel: OnlineChannelCode;
  channelName: string;
  /** The bank's transaction reference (also the receipt's transaction id). */
  txnRef: string;
  /** The bill number the parent paid = the fee voucher number. */
  voucherNo: string;
  campus: CampusCode;
  grNo: string;
  studentName: string;
  amount: Rupees;
  /** What the voucher needed when the money came. */
  amountDue?: Rupees;
  paidAt: IsoDateTime;
  paidOn: IsoDate;
  receivedAt: IsoDateTime;
  /** NOTIFY: the bank's message · RETURN: brought back by the parent's browser · SETTLEMENT: made from the bank's file. */
  source: "NOTIFY" | "RETURN" | "SETTLEMENT";
  status: OnlinePaymentStatus;
  /** The stored state: RECEIVED (receipt made) · MISMATCH (kept for review) · REVERSED. */
  state: "RECEIVED" | "MISMATCH" | "REVERSED";
  receiptNo?: string;
  note?: string;
  settledAmount?: Rupees;
  settledOn?: IsoDate;
  settlementMatch?: OnlineSettlementMatch;
  reversedAt?: IsoDateTime;
  reviewedAt?: IsoDateTime;
  reviewedBy?: string;
  reviewNote?: string;
  createdBy?: string;
  /** A payment kept for review that can still become a receipt. */
  canReceipt: boolean;
  /** A mismatch or reversal nobody has marked reviewed. */
  needsReview: boolean;
  /** Only on the single payment: the bank's message as received (passwords removed). */
  rawPayload?: string;
  reversalPayload?: string;
  rowVer: number;
}

export interface OnlinePaymentList {
  from: IsoDate;
  to: IsoDate;
  rows: OnlinePayment[];
  totals: { count: number; amount: Rupees; received: number; matched: number; mismatch: number; reversed: number; receipted: Rupees };
  channels: Array<{ code: OnlineChannelCode; name: string; kind: OnlineChannelKind; enabled: boolean }>;
  /** The test simulator is on for this API process. */
  simulator: boolean;
}

export interface OnlinePaymentQuery {
  from?: IsoDate;
  to?: IsoDate;
  channel?: OnlineChannelCode | "";
  status?: OnlinePaymentStatus | "";
  q?: string;
}

export type OnlineSettlementMatch = "MATCHED" | "AMOUNT_DIFF" | "NO_NOTICE" | "NOT_FOUND" | "OTHER_CAMPUS" | "DUPLICATE" | "BAD_ROW";

export const SETTLEMENT_MATCH_LABEL: Record<OnlineSettlementMatch, string> = {
  MATCHED: "Matched",
  AMOUNT_DIFF: "Amount differs",
  NO_NOTICE: "No message from the bank",
  NOT_FOUND: "No such bill",
  OTHER_CAMPUS: "Another campus",
  DUPLICATE: "Repeated row",
  BAD_ROW: "Unreadable row",
};

export interface OnlineSettlementLine {
  id: string;
  lineNo: number;
  txnRef?: string;
  voucherNo?: string;
  amount?: Rupees;
  paidOn?: IsoDate;
  match: OnlineSettlementMatch;
  note?: string;
  paymentId?: string;
  paymentAmount?: Rupees;
  receiptNo?: string;
  grNo?: string;
  studentName?: string;
  voucherStatus?: string;
  /** A NO_NOTICE row whose voucher is still open: "Make receipt". */
  canReceipt: boolean;
}

export interface OnlineSettlement {
  id: string;
  channel: OnlineChannelCode;
  channelName: string;
  campus: CampusCode;
  fileName: string;
  rows: number;
  uploadedAt: IsoDateTime;
  uploadedBy?: string;
  matched: number;
  amountDiff: number;
  noNotice: number;
  notFound: number;
  other: number;
  amount: Rupees;
  /** The school account the channel settles this campus's money into. */
  account?: { bankName: string; accountName: string; last4?: string };
  lines?: OnlineSettlementLine[];
}

export interface OnlineChannelKey {
  field: "secretEnvKey" | "userEnvKey" | "passwordEnvKey" | "gatewayUrlEnvKey";
  label: string;
  /** The name of the line in the server's .env file. */
  name: string;
  /** Whether that line has a value (the value itself is never sent). */
  set: boolean;
}

export interface OnlineChannel {
  code: OnlineChannelCode;
  kind: OnlineChannelKind;
  name: string;
  enabled: boolean;
  /** One step per line, as parents see them. */
  steps: string;
  secretEnvKey?: string;
  userEnvKey?: string;
  passwordEnvKey?: string;
  gatewayUrlEnvKey?: string;
  modifiedAt: IsoDateTime;
  modifiedBy?: string;
  rowVer: number;
  accounts: Array<{ campus: CampusCode; accountId: string; accountName: string; bankName: string; last4?: string }>;
  keys: OnlineChannelKey[];
  /** What the server still needs before the channel can take payments (key names). */
  missing: string[];
  /** On (the simulator: ONLINE_PAY_SIMULATOR=1 on the API). */
  switchedOn: boolean;
  /** On and set up: parents can pay through it. */
  ready: boolean;
  /** Paths (under the API's address) to give the bank's technical team. */
  hooks: { billInquiry: string; billPayment: string; reversal: string; notify: string; return: string };
}

export interface OnlineChannels {
  canEdit: boolean;
  channels: OnlineChannel[];
  bankAccounts: Array<{ id: string; campus: CampusCode; code: string; name: string; bankName: string; last4?: string }>;
  simulator: boolean;
  publicBaseSet: boolean;
}

export interface OnlineChannelSave {
  enabled: boolean;
  displayName: string;
  steps: string;
  secretEnvKey?: string;
  userEnvKey?: string;
  passwordEnvKey?: string;
  gatewayUrlEnvKey?: string;
  accounts: Array<{ campus: CampusCode; accountId: string }>;
  rowVer: number;
}

/* ================================================================== portal */

export interface PortalPayOnline {
  /** The voucher to pay (the child's open voucher); null when none is open. */
  bill: {
    voucherNo: string;
    month: string;
    dueDate: IsoDate;
    validUntil: IsoDate;
    status: "unpaid" | "paid" | "blocked";
    /** What paying today takes (late fine included). */
    amountNow: Rupees;
    amountWithin: Rupees;
    amountAfter: Rupees;
  } | null;
  /** Channels that are switched on, in order. */
  channels: Array<{ code: OnlineChannelCode; name: string; kind: OnlineChannelKind; steps: string[]; payNow: boolean; test: boolean }>;
  /** The child's latest online payment of the last three days. */
  lastPayment: { channel: OnlineChannelCode; channelName: string; amount: Rupees; paidAt: IsoDateTime; receiptNo?: string; voucherNo: string; status: "received" | "mismatch" | "reversed" } | null;
}

export interface PortalCheckout {
  txnRef: string;
  channel: OnlineChannelCode;
  voucherNo: string;
  amount: Rupees;
  expiresAt?: IsoDateTime;
  /** Where the browser posts `fields`: an absolute URL (a real gateway) or a path under the API base (the simulator). */
  actionUrl: string;
  method: "POST";
  fields: Record<string, string>;
}

const base = "/fees/online";
const child = (grNo: string) => `/portal/children/${encodeURIComponent(grNo)}`;

export const feesOnlineApi = {
  payments: (ctx: Ctx, q: OnlinePaymentQuery) => apiFetch<OnlinePaymentList>(`${base}/payments`, { query: { ...ctxQuery(ctx), ...q } }),
  payment: (id: string) => apiFetch<OnlinePayment>(`${base}/payments/${encodeURIComponent(id)}`),
  review: (id: string, body: { note: string; rowVer: number }) => apiFetch<OnlinePayment>(`${base}/payments/${encodeURIComponent(id)}/review`, { method: "POST", body }),
  makeReceipt: (id: string, idempotencyKey: string) => apiFetch<OnlinePayment>(`${base}/payments/${encodeURIComponent(id)}/receipt`, { method: "POST", idempotencyKey }),
  settlements: (ctx: Ctx) => apiFetch<{ files: OnlineSettlement[] }>(`${base}/settlements`, { query: ctxQuery(ctx) }),
  settlement: (id: string) => apiFetch<OnlineSettlement>(`${base}/settlements/${encodeURIComponent(id)}`),
  /** The file itself is the body (CSV or .xlsx). */
  importSettlement: (ctx: Ctx, channel: OnlineChannelCode, file: File) =>
    apiFetch<OnlineSettlement>(`${base}/settlements`, { method: "POST", body: file, query: { ...ctxQuery(ctx), channel, fileName: file.name } }),
  lineReceipt: (lineId: string, idempotencyKey: string) => apiFetch<OnlineSettlement>(`${base}/settlement-lines/${encodeURIComponent(lineId)}/receipt`, { method: "POST", idempotencyKey }),
  /** A link (GET) to an empty settlement file with the columns read. */
  templateUrl: (ctx: Ctx) => `/api${base}/settlements/template?campus=${ctx.campus}&session=${ctx.session}`,
  channels: (ctx: Ctx) => apiFetch<OnlineChannels>(`${base}/channels`, { query: ctxQuery(ctx) }),
  saveChannel: (code: OnlineChannelCode, body: OnlineChannelSave) => apiFetch<OnlineChannel>(`${base}/channels/${code}`, { method: "PUT", body }),

  /* portal */
  payOnline: (grNo: string) => apiFetch<PortalPayOnline>(`${child(grNo)}/pay-online`),
  checkout: (grNo: string, body: { channel: OnlineChannelCode; returnUrl: string }) => apiFetch<PortalCheckout>(`${child(grNo)}/pay-online/checkout`, { method: "POST", body }),
};

export const feesOnlineQueries = {
  all: () => ["fees", "online"] as const,
  payments: (ctx: Ctx, q: OnlinePaymentQuery) =>
    queryOptions({ queryKey: ["fees", "online", ...ctxKey(ctx), "payments", q], queryFn: () => feesOnlineApi.payments(ctx, q) }),
  payment: (id: string) => queryOptions({ queryKey: ["fees", "online", "payment", id], queryFn: () => feesOnlineApi.payment(id) }),
  settlements: (ctx: Ctx) => queryOptions({ queryKey: ["fees", "online", ...ctxKey(ctx), "settlements"], queryFn: () => feesOnlineApi.settlements(ctx) }),
  settlement: (id: string) => queryOptions({ queryKey: ["fees", "online", "settlement", id], queryFn: () => feesOnlineApi.settlement(id) }),
  channels: (ctx: Ctx) => queryOptions({ queryKey: ["fees", "online", ...ctxKey(ctx), "channels"], queryFn: () => feesOnlineApi.channels(ctx) }),
  /** Portal: cached under the portal's own key (cleared on sign-out). */
  payOnline: (grNo: string) => queryOptions({ queryKey: ["portal", "child", grNo, "pay-online"], queryFn: () => feesOnlineApi.payOnline(grNo) }),
};
