import { attendanceQueries, CURRENT_SESSION, type RegisterCode } from "@mtb/api";
import { formatPercent, formatSession, pakistanToday, type AttendanceCode, type IsoDate } from "@mtb/domain";
import { AnimatedNumber, buttonClassName, EmptyState, StatCard, StatusBadge, type AttendanceStatus } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { CREST_SRC, footerBoxes, Letterhead } from "../../app/print/letterhead";
import { Page, PageHeader } from "../../app/shell/page";
import { SubNav, type SubNavItem } from "../../app/shell/SubNav";
import "./attendance.css";

/** Today in Pakistan (the backend's "today" too). */
export function useToday(): IsoDate {
  return pakistanToday();
}

const NAV: SubNavItem[] = [
  { to: "/attendance", label: "Today", icon: "attendance", exact: true },
  { to: "/attendance/class-summary", label: "Class summary", icon: "listChecks" },
  { to: "/attendance/monthly", label: "Monthly sheet", icon: "calendar" },
  { to: "/attendance/students", label: "Student reports", icon: "user" },
  { to: "/attendance/absentees", label: "Absentees", icon: "message" },
  { to: "/attendance/calendar", label: "School calendar", icon: "flag" },
  { to: "/attendance/summary", label: "Summary", icon: "trendUp" },
];

/** Page, header with campus and session (and a read-only note for an earlier session), and the module's tabs. */
export function AttendanceShell({ title, context, actions, meta, children }: { title: string; context?: ReactNode; actions?: ReactNode; meta?: ReactNode; children: ReactNode }) {
  const readOnly = useReadOnly();
  const { session } = useCtx();
  const note = readOnly ? (
    <StatusBadge status="neutral" icon="lock" title={`Registers of ${formatSession(session)} can be read and printed, not changed. Switch to ${formatSession(CURRENT_SESSION)} to mark registers.`}>
      Session {formatSession(session)} is read-only
    </StatusBadge>
  ) : null;
  const headMeta = meta || note ? (
    <>
      {note}
      {meta}
    </>
  ) : undefined;
  return (
    <Page>
      <PageHeader title={title} {...(context !== undefined ? { context } : {})} {...(actions ? { actions } : {})} {...(headMeta ? { meta: headMeta } : {})} />
      <SubNav items={NAV} label="Attendance" />
      {children}
    </Page>
  );
}

/** Today's registers and today's absentees only exist in the current session; the rest stays open to read. */
export function PastSessionNote({ what }: { what: string }) {
  const { session } = useCtx();
  return (
    <div className="mtb-card">
      <EmptyState
        icon="lock"
        title={`Session ${formatSession(session)} is read-only`}
        description={`${what} belong to the current session. The ${formatSession(session)} registers, monthly sheets, student reports and summary stay open to read and print.`}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/attendance/monthly" className={buttonClassName({ size: "sm", variant: "primary" })}>
              Open monthly sheets
            </Link>
            <Link to="/attendance/students" className={buttonClassName({ size: "sm" })}>
              Student reports
            </Link>
          </div>
        }
      />
    </div>
  );
}

export interface SessionSpan {
  session: number;
  readOnly: boolean;
  /** Today in Pakistan. */
  today: IsoDate;
  /**
   * First day the session's registers can be read for (the server's read span: the session's first day, or an
   * earlier first register: old classes sometimes started before April).
   */
  starts: IsoDate;
  /** Last day with registers: today in the current session, the read span's last day in an earlier one. */
  last: IsoDate;
  /** The session's last day (a day off can be marked up to it). */
  sessionEnds: IsoDate;
  /** The campus's weekly days off, 0 = Sunday … 6 = Saturday. */
  weeklyOff: number[];
  /** False until the school calendar has answered; queries that depend on the span wait for it. */
  ready: boolean;
}

/**
 * The days the selected session's registers cover, from the school calendar (GET /attendance/calendar: registersFrom,
 * registersTo, weeklyOff). Until it answers, the session's April–March dates stand in and `ready` is false.
 */
export function useSessionSpan(): SessionSpan {
  const ctx = useCtx();
  const readOnly = useReadOnly();
  const today = useToday();
  const cal = useQuery(attendanceQueries.calendar(ctx));
  const d = cal.data;
  const starts = d?.registersFrom ?? d?.starts ?? `${ctx.session}-04-01`;
  const ends = d?.registersTo ?? d?.ends ?? `${ctx.session + 1}-03-31`;
  return {
    session: ctx.session,
    readOnly,
    today,
    starts,
    last: ends < today ? ends : today,
    sessionEnds: d?.ends ?? `${ctx.session + 1}-03-31`,
    weeklyOff: d?.weeklyOff ?? [0],
    ready: !!d,
  };
}

/** The last day on or before a date that is not a weekly day off (the server knows the holidays). */
export function lastOpenDay(d: IsoDate, weeklyOff: number[]): IsoDate {
  const x = new Date(`${d}T00:00:00Z`);
  for (let i = 0; i < 7 && weeklyOff.includes(x.getUTCDay()); i++) x.setUTCDate(x.getUTCDate() - 1);
  return x.toISOString().slice(0, 10);
}

/** A class teacher's name, or "—" while the section has none. */
export const teacherText = (name: string | undefined) => (name ? name : "—");

/** One wording for failed requests in every module. */
export { errorText, LoadError as QueryError } from "../../app/shell/load-error";

export const CODE_STATUS: Record<AttendanceCode, AttendanceStatus> = { P: "present", A: "absent", L: "leave", LT: "late", H: "holiday" };

export function CodeBadge({ code, compact }: { code: AttendanceCode; compact?: boolean }) {
  return (
    <StatusBadge status={CODE_STATUS[code]} dot={!compact}>
      {compact ? code : undefined}
    </StatusBadge>
  );
}

/** Office staff, the principal and admins can mark a register for a teacher and request changes (teachers mark their own under Teaching). */
export function useCanMark(): boolean {
  return useCan("attendance.mark");
}

/** Class-sections at the current campus (for pickers). */
export function useSections() {
  const ctx = useCtx();
  return useQuery({ ...attendanceQueries.sections(ctx), enabled: ctx.campus !== "ALL" });
}

/** "2026-10" → "October 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${y}`;
}

/** "2026-04" … "2026-11": every month from one date's month to another's, oldest first. */
export function monthsBetween(from: IsoDate, to: IsoDate): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number) as [number, number];
  for (let guard = 0; guard < 120 && `${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7); guard++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (m === 12) {
      m = 1;
      y++;
    } else m++;
  }
  return out;
}

/** Months of the session's registers up to its last day with registers (this month in the current session), newest first. */
export function sessionMonths(span: SessionSpan): string[] {
  return monthsBetween(span.starts, span.last).reverse();
}

export const pctText = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toFixed(1)}%`);

/** A percentage stat: the animated figure, or "—" when there is nothing to divide by. */
export function PctValue({ value }: { value: number | null | undefined }) {
  return value === null || value === undefined ? <>—</> : <AnimatedNumber value={value} decimals={1} format={(v) => formatPercent(v)} />;
}

/** StatCard meter props for a percentage that may be missing (no meter then). */
export const pctMeter = (value: number | null | undefined, meterLabel: string) => (value === null || value === undefined ? {} : { meter: value, meterLabel });

export const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * A KPI row whose figures can't come: the tiles' labels with "—", in place of loading tiles that never ended when the
 * request failed or there was nothing to ask for (audit, 07-Dec-2026).
 */
export function KpiPlaceholders({ labels, foot }: { labels: string[]; foot: string }) {
  return (
    <>
      {labels.map((label, i) => (
        <div key={label} style={stagger(i)}>
          <StatCard label={label} value="—" foot={foot} />
        </div>
      ))}
    </>
  );
}

/**
 * A printout that mounts only while it prints: the hidden copy was rebuilt with every change on the page (audit,
 * 07-Dec-2026). `print()` mounts it, then opens the print dialog; Ctrl+P mounts it before the browser lays out the
 * pages; it goes when the dialog closes. What prints is unchanged.
 */
export function usePrintOnDemand() {
  const [printing, setPrinting] = useState(false);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    // The crest is in the browser's memory before a sheet mounts, so the letterhead prints with it.
    new Image().src = CREST_SRC;
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => window.print(), 80);
    return () => window.clearTimeout(t);
  }, [asked]);
  return {
    printing,
    print: () => {
      setPrinting(true);
      setAsked((n) => n + 1);
    },
  };
}

/** The register codes in the order staff mark them. */
export const MARK_ORDER: RegisterCode[] = ["P", "A", "L", "LT"];

/**
 * A printed sheet: appears only when printing, always black on white, with the school's letterhead (as the old
 * reports printed it), sign-off lines, and the old footer ("Print DateTime …" and "Page No x of y") on every page.
 * `landscape` for wide grids (monthly register), portrait for slips and lists. `head` replaces the letterhead when a
 * sheet copies an old report with its own heading (a letterhead in it takes className="att-print-lh" for the same
 * spacing); `ruled` draws a rule under the letterhead; `signatures={[]}` leaves the sign-off lines out.
 */
export function PrintSheet({ title, scope, landscape, ruled, signatures = ["Class teacher", "Principal"], head, children }: { title: ReactNode; scope: string; landscape?: boolean; ruled?: boolean; signatures?: string[]; head?: ReactNode; children: ReactNode }) {
  const { campus } = useCtx();
  const page = landscape ? "size: A4 landscape; margin: 10mm 10mm 14mm;" : "size: A4 portrait; margin: 12mm 12mm 16mm;";
  return (
    <section className={`mtb-print-area att-print-only ${landscape ? "att-print-landscape" : "att-print-portrait"}`} aria-hidden="true">
      <style>{`@page { ${page}${footerBoxes()} }`}</style>
      {head ?? <Letterhead campus={campus} campusName={campusLabel(campus)} title={title} sub={scope} className="att-print-lh" {...(ruled ? { ruled } : {})} />}
      {children}
      {signatures.length > 0 && (
        <div className="att-print-sign">
          {signatures.map((s) => (
            <div key={s}>{s}: signature and date</div>
          ))}
        </div>
      )}
    </section>
  );
}
