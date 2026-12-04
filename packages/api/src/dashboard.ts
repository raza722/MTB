import type { AttendanceCode, IsoDate, IsoDateTime, Rupees } from "@mtb/domain";
import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "./client";
import { ctxKey, ctxQuery, type CampusCode, type Ctx } from "./context";

export interface CampusComparisonRow {
  campus: CampusCode;
  name: string;
  /** null when nothing was marked at the campus today ("—"). */
  attendancePercent: number | null;
  /** null at a campus where the caller has no fees.view. */
  collected: Rupees | null;
  target: Rupees | null;
  arrears: Rupees | null;
}

/** One school day (Sundays are closed and left out). The last point is today, so far. */
export interface CollectionDay {
  date: IsoDate;
  amount: Rupees;
  receipts: number;
}

export interface AttendanceTrendDay {
  date: IsoDate;
  /** null on a day with registers but nothing marked ("—"). */
  percent: number | null;
}

/** Attendance today by class (one campus) or by campus (all campuses). */
export interface AttendanceGroup {
  label: string;
  attended: number;
  marked: number;
  percent: number;
}

export type DashboardActivityKind = "RECEIPT" | "CANCELLATION" | "ATTENDANCE" | "CORRECTION" | "SMS" | "ADMISSION" | "RESULT";

export interface DashboardActivity {
  id: string;
  kind: DashboardActivityKind;
  at: IsoDateTime;
  campus: CampusCode;
  title: string;
  detail: string;
  by?: string;
  amount?: Rupees;
  /** A document the row opens, e.g. a receipt number. */
  receiptNo?: string;
}

/**
 * A coming entry of the school calendar (Attendance › Calendar), or an entrance test day. Fee due dates and late-fine
 * days left the dashboard with the fee figures (change request, 03-Dec-2026).
 */
export interface DashboardEvent {
  id: string;
  /** The first day; before today for an entry that is already running. */
  date: IsoDate;
  /** The last day of an entry of several days. */
  to?: IsoDate;
  title: string;
  /** The entry's note, or "" when it has none. */
  detail: string;
  kind: "HOLIDAY" | "VACATION" | "EXAM" | "EVENT" | "OFFDAY" | "PREP" | "TEST";
}

export interface DashboardSummary {
  /** The server's day (Pakistan time): the Hero date, "Yesterday" in activity, today's collection bar. */
  today: IsoDate;
  /**
   * Today's student registers. percent and deltaPts are null when nothing is marked today (or yesterday, for the
   * delta): shown as "—". total = students marked so far; present includes late arrivals. students = on roll today in
   * the open sections; notMarked = students - total. dayOff says why there is no school today (one campus), else null.
   */
  attendance: {
    percent: number | null;
    present: number;
    total: number;
    deltaPts: number | null;
    students: number;
    absent: number;
    onLeave: number;
    notMarked: number;
    dayOff: string | null;
  };
  /*
   * Each figure only where the caller holds the right of the screen that owns it, as the old software showed money
   * only on the Fee tab and fee reports an account was given: fees.view for feesToday, month, arrears,
   * collectionsTrend and feeStatus; admissions.view; sms.view. The dashboard no longer draws the fee figures
   * (change request, 03-Dec-2026); they are still answered for fees.view holders.
   */
  feesToday?: { amount: Rupees; receipts: number };
  month?: { collected: Rupees; target: Rupees };
  arrears?: { amount: Rupees; students: number };
  admissions?: { session: number; week: number };
  sms?: { delivered: number; failed: number; queued: number };
  /**
   * Staff on roll today and how many came in (Staff & payroll attendance), for every dashboard.view holder: counts
   * only. present includes late arrivals and half days; total = present + absent + onLeave + notMarked.
   */
  staff: { total: number; present: number; absent: number; late: number; onLeave: number; notMarked: number };
  /** School days in the last 30 calendar days, oldest first. */
  collectionsTrend?: CollectionDay[];
  /** Last 14 school days, oldest first; the last point is today. */
  attendanceTrend: AttendanceTrendDay[];
  /** Students by fee status this month. */
  feeStatus?: { paid: number; unpaid: number; overdue: number };
  attendanceGroups: AttendanceGroup[];
  /** Newest first. */
  activity: DashboardActivity[];
  /** Soonest first. */
  upcoming: DashboardEvent[];
  /** Only with "All campuses". */
  campuses?: CampusComparisonRow[];
}

interface ApprovalBase {
  id: string;
  campus: CampusCode;
  campusName: string;
  requestedBy: string;
  requestedAt: IsoDateTime;
  student: { name: string; grNo: string; classSection: string };
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy?: string;
  decidedAt?: IsoDateTime;
}

export interface AttendanceCorrectionApproval extends ApprovalBase {
  kind: "ATTENDANCE_CORRECTION";
  date: IsoDate;
  from: AttendanceCode;
  to: AttendanceCode;
  reason: string;
}

export interface ReceiptCancellationApproval extends ApprovalBase {
  kind: "RECEIPT_CANCELLATION";
  cnNo: string;
  receiptNo: string;
  amount: Rupees;
  reason: string;
  note: string;
}

/** Cancel an unpaid one-off charge on a student's ledger (fee office request). */
export interface ChargeCancellationApproval extends ApprovalBase {
  kind: "CHARGE_CANCELLATION";
  chargeId: string;
  /** "Re-admission fee" */
  head: string;
  amount: Rupees;
  dueDate: IsoDate;
  reason: string;
}

export type Approval = AttendanceCorrectionApproval | ReceiptCancellationApproval | ChargeCancellationApproval;

export const dashboardApi = {
  summary: (ctx: Ctx) => apiFetch<DashboardSummary>("/dashboard", { query: ctxQuery(ctx) }),
  approvals: (ctx: Ctx) => apiFetch<Approval[]>("/approvals", { query: { ...ctxQuery(ctx), status: "PENDING" } }),
  decide: (id: string, decision: "APPROVE" | "REJECT", note?: string) => apiFetch<Approval>(`/approvals/${encodeURIComponent(id)}/decide`, { method: "POST", body: { decision, note } }),
};

export const dashboardQueries = {
  summary: (ctx: Ctx) => queryOptions({ queryKey: ["dashboard", ...ctxKey(ctx)], queryFn: () => dashboardApi.summary(ctx) }),
  approvals: (ctx: Ctx) => queryOptions({ queryKey: ["approvals", ...ctxKey(ctx)], queryFn: () => dashboardApi.approvals(ctx) }),
};
