import {
  attendanceQueries,
  breaksAfter,
  clockTime,
  countLessons,
  findTimetableClashes,
  isFriday,
  maxPeriodsOf,
  periodsOn,
  periodTime,
  SEASON_LABEL,
  streamShort,
  TIMETABLE_DAYS,
  timetableQueries,
  toMinutes,
  type BellDay,
  type BellSchedule,
  type TimetableBoard,
  type TimetableClash,
  type TimetableDay,
  type TimetableSlot,
  type TimetableTeacher,
} from "@mtb/api";
import { formatSession, pakistanToday, type IsoDate } from "@mtb/domain";
import { Icon, Select } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { footerBoxes, Letterhead } from "../../app/print/letterhead";
import { Page, PageHeader } from "../../app/shell/page";
import { SubNav, type SubNavItem } from "../../app/shell/SubNav";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import "./timetable.css";

/** Today in Pakistan (the backend's "today" too: cover and teacher texts are for today or later). */
export function useToday(): IsoDate {
  return pakistanToday();
}

/** The timetable weekday of a date (1 = Monday … 6 = Saturday); null on Sunday, the weekly holiday. */
export function weekdayOfDate(date: IsoDate): TimetableDay | null {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? null : (d as TimetableDay);
}

/** Today's timetable weekday; null on Sunday. */
export function useTodayDay(): TimetableDay | null {
  return weekdayOfDate(useToday());
}

/**
 * The session's first and last day, from the campus calendar (Attendance) when the user may read it. Without it the
 * date pickers are not limited: the server still refuses a day outside the session.
 */
export function useSessionDays(): { starts?: IsoDate; ends?: IsoDate } {
  const ctx = useCtx();
  const canCalendar = useCan("attendance.view");
  const cal = useQuery({ ...attendanceQueries.calendar(ctx), enabled: canCalendar && ctx.campus !== "ALL" });
  return cal.data ? { starts: cal.data.starts, ends: cal.data.ends } : {};
}

const NAV: SubNavItem[] = [
  { to: "/timetable", label: "Class timetables", icon: "layers", exact: true },
  { to: "/timetable/teachers", label: "Teacher timetables", icon: "user" },
  { to: "/timetable/substitutions", label: "Cover for absent teachers", icon: "refresh" },
  { to: "/timetable/weekly", label: "Periods per subject", icon: "listChecks" },
  { to: "/timetable/periods", label: "Bell timings", icon: "clock" },
  { to: "/timetable/generate", label: "Generate timings", icon: "bolt" },
  { to: "/timetable/history", label: "History", icon: "folderOpen" },
];

export function TimetableShell({ title, context, actions, meta, children }: { title: string; context?: ReactNode; actions?: ReactNode; meta?: ReactNode; children: ReactNode }) {
  const readOnly = useReadOnly();
  const { session } = useCtx();
  return (
    <Page>
      <PageHeader
        title={title}
        {...(context !== undefined ? { context } : {})}
        {...(actions ? { actions } : {})}
        meta={
          <>
            {meta}
            {readOnly && <span className="text-small text-ink-muted">Session {formatSession(session)} · read-only</span>}
          </>
        }
      />
      <SubNav items={NAV} label="Timetable" />
      {children}
    </Page>
  );
}

/** One wording for failed requests in every module. */
export { errorText, LoadError as QueryError } from "../../app/shell/load-error";

/** The campus timetable (one query shared by every timetable page). */
export function useBoard() {
  const ctx = useCtx();
  return useQuery({ ...timetableQueries.board(ctx), enabled: ctx.campus !== "ALL" });
}

/** Can change the timetable here: permission, current session. */
export function useCanEdit(): boolean {
  const canManage = useCan("timetable.manage");
  const readOnly = useReadOnly();
  return canManage && !readOnly;
}

export const dayLong = (d: TimetableDay) => TIMETABLE_DAYS.find((x) => x.day === d)!.long;

/** "break 10:10–10:35 after period 4" or, with more breaks, "breaks after periods 2 (09:00–09:10) and 4 (10:10–10:30)". */
export function breakText(day: BellDay): string {
  const list = day.breaks ?? (day.breakStart ? [{ after: day.periods.find((p) => p.end === day.breakStart)?.no ?? 0, start: day.breakStart, end: day.breakEnd ?? day.breakStart }] : []);
  if (!list.length) return "no break";
  if (list.length === 1) return `break ${clockTime(list[0]!.start)}–${clockTime(list[0]!.end)} after period ${list[0]!.after}`;
  const parts = list.map((b) => `${b.after} (${clockTime(b.start)}–${clockTime(b.end)})`);
  return `breaks after periods ${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
export const dayShort = (d: TimetableDay) => TIMETABLE_DAYS.find((x) => x.day === d)!.short;

export interface BoardIndex {
  subject: (id: string) => { name: string; short: string; tint: number };
  teacher: (id: string | null) => TimetableTeacher | undefined;
  /** Clashes on the board and the slot ids they touch. */
  clashes: TimetableClash[];
  clashOf: (slotId: string) => TimetableClash[];
  maxPeriods: number;
  /** A period's time; pass the class to use its own bell timings (seniors run on their own). */
  timeOf: (day: TimetableDay, period: number, classSection?: string) => { start: string; end: string } | undefined;
  /* The lessons, looked up by class and by teacher. Each list keeps the board's order; the lists are shared, so copy one before sorting it. */
  /** Lessons of one class in one period (whole class, or one per group). */
  cell: (classSection: string, day: TimetableDay, period: number) => TimetableSlot[];
  /** The period is split between groups (some lesson is for one group only). */
  split: (classSection: string, day: TimetableDay, period: number) => boolean;
  /** Every lesson of one class. */
  ofSection: (classSection: string) => TimetableSlot[];
  /** One class's lessons in one period of the day, across the week (the master sheets). */
  sectionPeriod: (classSection: string, period: number) => TimetableSlot[];
  /** Every lesson of one teacher. */
  ofTeacher: (teacherId: string) => TimetableSlot[];
  /** One teacher's lessons on one day. */
  teacherDay: (teacherId: string, day: TimetableDay) => TimetableSlot[];
  /** One teacher's lessons in one period. */
  teacherAt: (teacherId: string, day: TimetableDay, period: number) => TimetableSlot[];
  /** One teacher's lessons in one period of the day, across the week (the master sheets and slips). */
  teacherPeriod: (teacherId: string, period: number) => TimetableSlot[];
  /** A teacher's periods a week (a combined class counts once). */
  weekLoad: (teacherId: string) => number;
}

const NO_SLOTS: TimetableSlot[] = [];

export function useBoardIndex(board: TimetableBoard | undefined): BoardIndex | null {
  return useMemo(() => {
    if (!board) return null;
    // nine subject colours (tt-c0…8 in timetable.css), as on the Class timetables board
    const subjects = new Map(board.subjects.map((s, i) => [s.id, { name: s.name, short: s.short, tint: i % 9 }]));
    const teachers = new Map(board.teachers.map((t) => [t.id, t]));
    const clashes = findTimetableClashes(board);
    const bySlot = new Map<string, TimetableClash[]>();
    for (const c of clashes) for (const id of c.slotIds) bySlot.set(id, [...(bySlot.get(id) ?? []), c]);
    // Every slot filed once by class, teacher, day and period: the grids, master sheets and print pages read these
    // instead of scanning the whole campus's slots for every cell (audit, 07-Dec-2026).
    const lists = new Map<string, TimetableSlot[]>();
    const file = (key: string, s: TimetableSlot) => {
      const list = lists.get(key);
      if (list) list.push(s);
      else lists.set(key, [s]);
    };
    for (const s of board.slots) {
      file(`c|${s.classSection}`, s);
      file(`c|${s.classSection}|${s.day}|${s.period}`, s);
      file(`cp|${s.classSection}|${s.period}`, s);
      if (s.teacherId) {
        file(`t|${s.teacherId}`, s);
        file(`t|${s.teacherId}|${s.day}`, s);
        file(`t|${s.teacherId}|${s.day}|${s.period}`, s);
        file(`tp|${s.teacherId}|${s.period}`, s);
      }
    }
    const get = (key: string) => lists.get(key) ?? NO_SLOTS;
    const loads = new Map<string, number>();
    return {
      subject: (id: string) => subjects.get(id) ?? { name: id, short: id, tint: 0 },
      teacher: (id: string | null) => (id ? teachers.get(id) : undefined),
      clashes,
      clashOf: (id: string) => bySlot.get(id) ?? [],
      maxPeriods: maxPeriodsOf(board),
      timeOf: (day: TimetableDay, period: number, classSection?: string) => (classSection ? periodTime(board, classSection, day, period) : (isFriday(day) ? board.friday : board.normal).periods.find((p) => p.no === period)),
      cell: (cs: string, day: TimetableDay, period: number) => get(`c|${cs}|${day}|${period}`),
      split: (cs: string, day: TimetableDay, period: number) => get(`c|${cs}|${day}|${period}`).some((s) => s.stream),
      ofSection: (cs: string) => get(`c|${cs}`),
      sectionPeriod: (cs: string, period: number) => get(`cp|${cs}|${period}`),
      ofTeacher: (id: string) => get(`t|${id}`),
      teacherDay: (id: string, day: TimetableDay) => get(`t|${id}|${day}`),
      teacherAt: (id: string, day: TimetableDay, period: number) => get(`t|${id}|${day}|${period}`),
      teacherPeriod: (id: string, period: number) => get(`tp|${id}|${period}`),
      weekLoad: (id: string) => {
        let n = loads.get(id);
        if (n === undefined) {
          n = countLessons(get(`t|${id}`));
          loads.set(id, n);
        }
        return n;
      },
    };
  }, [board]);
}

export const teacherShort = (name: string) => name.replace(/^(Mr|Ms|Mrs)\s+/, "");

/** Lessons of one class in one period (whole class, or one per group). */
export const cellSlots = (board: Pick<TimetableBoard, "slots">, classSection: string, day: TimetableDay, period: number) => board.slots.filter((s) => s.classSection === classSection && s.day === day && s.period === period);

/** The period is split between groups (some lesson is for one group only). */
export const isSplit = (board: Pick<TimetableBoard, "slots">, classSection: string, day: TimetableDay, period: number) => cellSlots(board, classSection, day, period).some((s) => s.stream);

/** "9-A" or "9-A Bio" — a lesson's class, with the group when the class is split. */
export const lessonClass = (s: Pick<TimetableSlot, "classSection" | "stream">) => (s.stream ? `${s.classSection} ${streamShort(s.stream)}` : s.classSection);

/** Days as short names, runs collapsed: [1,2,3,4,5,6] → "Mon–Sat", [1,3] → "Mon, Wed". */
export function collapseDays(days: TimetableDay[]): string {
  const list = [...new Set(days)].sort((a, b) => a - b);
  const runs: Array<[TimetableDay, TimetableDay]> = [];
  for (const d of list) {
    const last = runs[runs.length - 1];
    if (last && d === last[1] + 1) last[1] = d;
    else runs.push([d, d]);
  }
  return runs.map(([a, b]) => (a === b ? dayShort(a) : b === a + 1 ? `${dayShort(a)}, ${dayShort(b)}` : `${dayShort(a)}–${dayShort(b)}`)).join(", ");
}

export interface GridCell {
  content: ReactNode;
  className?: string;
  onClick?: () => void;
  label: string;
  /** Its own start time, shown in the corner (a class on other bell timings). */
  time?: string;
}

/**
 * The weekly grid: days down the side, periods across, the break as a narrow column. Friday is the short day:
 * periods past its last one show as closed, and each Friday cell carries its own time. A class with groups gets a
 * "G" column: a period taught to the whole class spans the group rows, a split period has one cell per group.
 */
export function TimetableGrid({
  board,
  cell,
  caption,
  highlightToday = true,
  schedule = board.schedule,
  periods: periodCount,
  streams = [],
  split,
}: {
  board: TimetableBoard;
  cell: (day: TimetableDay, period: number, stream: string | null) => GridCell;
  caption: string;
  highlightToday?: boolean;
  /** Bell timings for the header and the closed periods (a class's own; the main ones by default). */
  schedule?: BellSchedule;
  /** Period columns; defaults to the schedule's longest day. */
  periods?: number;
  /** The class's groups: one row per group each day. */
  streams?: string[];
  /** Is this period split between the groups? */
  split?: (day: TimetableDay, period: number) => boolean;
}) {
  const todayDay = useTodayDay();
  const max = periodCount ?? Math.max(schedule.normal.periods, schedule.friday.periods);
  const periods = Array.from({ length: max }, (_, i) => i + 1);
  const days = board.days?.[schedule.id] ?? { normal: board.normal, friday: board.friday };
  const normal = days.normal;
  // a narrow column after every break of the day (change request 03-Dec-2026: more than one break)
  const breakSet = new Set(breaksAfter(normal).filter((b) => b < max));
  const breakAt = (p: number) => normal.breaks?.find((b) => b.after === p) ?? (normal.breakStart && breakSet.has(p) ? { start: normal.breakStart } : undefined);
  const rowsPerDay = streams.length || 1;
  const open = (day: TimetableDay, p: number) => p <= (periodCount ? Math.max(...(board.schedules ?? [schedule]).map((s) => periodsOn(s, day))) : periodsOn(schedule, day));
  let n = 0;
  const renderCell = (c: GridCell | null, day: TimetableDay, p: number, long: string, rowSpan?: number) => {
    n++;
    const style = { "--i": n } as CSSProperties;
    const ft = isFriday(day) ? days.friday.periods.find((x) => x.no === p) : undefined;
    const time = c?.time ?? (ft ? clockTime(ft.start).slice(0, 5) : undefined);
    return (
      <td key={p} {...(rowSpan && rowSpan > 1 ? { rowSpan } : {})}>
        {!c ? (
          <div className="tt-cell is-closed" aria-label={`${long}, period ${p}: no period`}>
            —
          </div>
        ) : c.onClick ? (
          <button type="button" className={`tt-cell ${c.className ?? ""}`} style={style} onClick={c.onClick} aria-label={c.label}>
            {time && <span className="tt-time">{time}</span>}
            {c.content}
          </button>
        ) : (
          <div className={`tt-cell ${c.className ?? ""}`} style={style} aria-label={c.label} role="group">
            {time && <span className="tt-time">{time}</span>}
            {c.content}
          </div>
        )}
      </td>
    );
  };
  return (
    <div className="tt-scroll">
      <table className="tt-grid">
        <caption className="mtb-sr-only">{caption}</caption>
        <thead>
          <tr>
            <th className="tt-day" scope="col">
              Day
            </th>
            {streams.length > 0 && (
              <th className="tt-group" scope="col" title="Group">
                G
              </th>
            )}
            {periods.map((p) => {
              const t = normal.periods.find((x) => x.no === p);
              return (
                <Fragment key={p}>
                  <th scope="col">
                    <b>Period {p}</b>
                    {t ? `${clockTime(t.start)}` : "—"}
                  </th>
                  {breakSet.has(p) && <th className="tt-break" aria-label={`Break ${breakAt(p) ? clockTime(breakAt(p)!.start) : ""}`} />}
                </Fragment>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {TIMETABLE_DAYS.flatMap(({ day, long }) =>
            Array.from({ length: rowsPerDay }, (_, gi) => {
              const stream = streams[gi] ?? null;
              const first = gi === 0;
              return (
                <tr key={`${day}-${gi}`} className={streams.length && gi === rowsPerDay - 1 ? "tt-day-end" : undefined}>
                  {first && (
                    <th scope="row" rowSpan={rowsPerDay} className={`tt-day ${highlightToday && day === todayDay ? "is-today" : ""}`}>
                      <b>{long}</b>
                      {isFriday(day) ? `Closes ${clockTime(days.friday.offTime)}` : day === todayDay && highlightToday ? "Today" : ""}
                    </th>
                  )}
                  {streams.length > 0 && (
                    <th scope="row" className="tt-group" title={stream ?? ""}>
                      {stream ? streamShort(stream) : ""}
                    </th>
                  )}
                  {periods.map((p) => {
                    const inDay = open(day, p);
                    const whole = !streams.length || !split?.(day, p);
                    if (whole && !first) return breakSet.has(p) ? <Fragment key={p} /> : null;
                    const c = inDay ? cell(day, p, whole ? null : stream) : null;
                    return (
                      <Fragment key={p}>
                        {renderCell(c, day, p, long, whole ? rowsPerDay : undefined)}
                        {breakSet.has(p) && first && (
                          <td className="tt-break" aria-hidden="true" rowSpan={rowsPerDay}>
                            {isFriday(day) ? "" : "Break"}
                          </td>
                        )}
                      </Fragment>
                    );
                  })}
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </div>
  );
}

export interface BreakRow {
  key: string | number;
  /** "Break 1" */
  name: string;
  /** The two boxes: after period and minutes (Bell timings), or around and minutes (Generate timings). */
  cells: [ReactNode, ReactNode];
  /** The remove button, when the break can be removed. */
  remove?: ReactNode;
}

/**
 * A day's breaks as a small table (Bell timings and Generate timings boards, 07-Dec-2026): the break's name, its two
 * boxes and a remove button on each row; the column names show once, in the heading row. Every box names its break
 * itself (aria-label), so the table reads the same with or without the headings.
 */
export function BreaksTable({ label, columns, rows }: { label: string; columns: [string, string]; rows: BreakRow[] }) {
  return (
    <div className="tt-brk" role="table" aria-label={label}>
      <div className="tt-brk-row" role="row">
        <span role="columnheader">
          <span className="mtb-sr-only">Break</span>
        </span>
        <span role="columnheader">{columns[0]}</span>
        <span role="columnheader">{columns[1]}</span>
        <span role="columnheader">
          <span className="mtb-sr-only">Remove</span>
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="tt-brk-row" role="row">
          <span role="rowheader" className="tt-brk-name">
            {r.name}
          </span>
          <div role="cell">{r.cells[0]}</div>
          <div role="cell">{r.cells[1]}</div>
          <div role="cell">{r.remove}</div>
        </div>
      ))}
    </div>
  );
}

/** Content of one lesson cell. */
export function LessonCell({ title, line, sub, flag }: { title: string; line?: string; sub?: string; flag?: "BLOCK" | "WARN" }) {
  return (
    <>
      <b>{title}</b>
      {line && <span>{line}</span>}
      {sub && <span>{sub}</span>}
      {flag && <Icon name={flag === "BLOCK" ? "alertCircle" : "alert"} size={14} className="tt-flag" label={flag === "BLOCK" ? "Clash" : "Warning"} />}
    </>
  );
}

/**
 * The heading on every printed timetable page, as the old timetable reports had it: the letterhead with the title,
 * then the filter at the left and the count at the right in bold ("Wing: Secondary" … "Total Staff: 19").
 * The session and bell season the timetable belongs to print small at the far right.
 */
export function PrintHead({ board, title, scope, right }: { board: TimetableBoard; title: string; scope: ReactNode; right?: ReactNode }) {
  return (
    <header className="tt-print-head">
      <Letterhead campus={board.campus} title={title} titleCase="as-is" titleSize="15pt" />
      <div className="tt-print-sub">
        <span>{scope}</span>
        <span>{right}</span>
        <span className="tt-print-season">
          Session {formatSession(board.session)} · {SEASON_LABEL[board.schedule.season]}
        </span>
      </div>
    </header>
  );
}

/** A printed timetable page (A4 landscape), black on white. A class with groups prints a "G" column, one row per group. */
export function PrintTimetable({
  board,
  title,
  scope,
  cell,
  schedule = board.schedule,
  periods: periodCount,
  streams = [],
  split,
}: {
  board: TimetableBoard;
  title: string;
  scope: string;
  cell: (day: TimetableDay, period: number, stream: string | null) => { title: string; line?: string; time?: string } | null;
  schedule?: BellSchedule;
  periods?: number;
  streams?: string[];
  split?: (day: TimetableDay, period: number) => boolean;
}) {
  const max = periodCount ?? Math.max(schedule.normal.periods, schedule.friday.periods);
  const periods = Array.from({ length: max }, (_, i) => i + 1);
  const days = board.days?.[schedule.id] ?? { normal: board.normal, friday: board.friday };
  const rowsPerDay = streams.length || 1;
  const open = (day: TimetableDay, p: number) => p <= (periodCount ? Math.max(...(board.schedules ?? [schedule]).map((s) => periodsOn(s, day))) : periodsOn(schedule, day));
  return (
    <div className="tt-print-page">
      <PrintHead board={board} title={title} scope={scope} />
      <table>
        <thead>
          <tr>
            <th className="l" style={{ width: "62pt" }}>
              Day
            </th>
            {streams.length > 0 && <th style={{ width: "40pt" }}>G</th>}
            {periods.map((p) => {
              const t = days.normal.periods.find((x) => x.no === p);
              return (
                <th key={p}>
                  {p}
                  <br />
                  {t ? `${clockTime(t.start).slice(0, 5)}–${clockTime(t.end).slice(0, 5)}` : ""}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {TIMETABLE_DAYS.flatMap(({ day, long }) =>
            Array.from({ length: rowsPerDay }, (_, gi) => {
              const stream = streams[gi] ?? null;
              const first = gi === 0;
              return (
                <tr key={`${day}-${gi}`}>
                  {first && (
                    <th className="l" rowSpan={rowsPerDay}>
                      {long}
                    </th>
                  )}
                  {streams.length > 0 && <td>{stream ? streamShort(stream) : ""}</td>}
                  {periods.map((p) => {
                    const whole = !streams.length || !split?.(day, p);
                    if (whole && !first) return null;
                    const span = whole && rowsPerDay > 1 ? { rowSpan: rowsPerDay } : {};
                    if (!open(day, p)) return <td key={p} className="shade" {...span} />;
                    const c = cell(day, p, whole ? null : stream);
                    const ft = isFriday(day) ? days.friday.periods.find((x) => x.no === p) : undefined;
                    const time = c?.time ?? (ft ? clockTime(ft.start).slice(0, 5) : undefined);
                    return (
                      <td key={p} className="tt-print-cell" {...span}>
                        {c ? (
                          <>
                            <b>{c.title}</b>
                            {c.line && <span>{c.line}</span>}
                          </>
                        ) : (
                          ""
                        )}
                        {time && <span>{time}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
      <p style={{ fontSize: "8pt" }}>
        {schedule.name}: {breakText(days.normal)}. Friday: {schedule.friday.periods} periods of {schedule.friday.periodMins} minutes, school closes at {clockTime(days.friday.offTime)}.
        {streams.length > 0 ? ` G: group (${streams.map((s) => `${streamShort(s)} = ${s}`).join(", ")}).` : ""}
      </p>
    </div>
  );
}

export interface PrintMatrixRow {
  key: string;
  label: string;
  sub?: string;
  /** One text per period column; "" for a free period. */
  cells: string[];
}

/**
 * A printed master sheet (A4 landscape): one row per teacher or section, one column per period
 * (the old "One Day Time Table", "Teacher Wise" and "Class Wise Master Sheet").
 */
export function PrintMatrix({ board, title, scope, right, rowHeader, columns, rows, note, timingRow }: { board: TimetableBoard; title: string; scope: ReactNode; right?: ReactNode; rowHeader: string; columns: Array<{ no: number; time?: string }>; rows: PrintMatrixRow[]; note?: string; timingRow?: boolean }) {
  return (
    <div className="tt-print-page">
      <PrintHead board={board} title={title} scope={scope} right={right} />
      {rows.length === 0 ? (
        <p>Nothing to print for these filters.</p>
      ) : (
        <table className="tt-print-matrix">
          {timingRow ? (
            // The old one-day sheet: "Lect# 1 …" over a "Timing" row with each period's start and end.
            <thead>
              <tr>
                <th style={{ width: "26pt" }}>Sr.#</th>
                <th style={{ width: "92pt" }}>{rowHeader}</th>
                {columns.map((c) => (
                  <th key={c.no}>Lect# {c.no}</th>
                ))}
              </tr>
              <tr>
                <th />
                <th>Timing</th>
                {columns.map((c) => (
                  <th key={c.no}>
                    {(c.time ?? "").split("–").map((t, j) => (
                      <span key={j} style={{ display: "block" }}>
                        {t}
                      </span>
                    ))}
                  </th>
                ))}
              </tr>
            </thead>
          ) : (
            <thead>
              <tr>
                <th style={{ width: "26pt" }}>Sr.#</th>
                <th style={{ width: "92pt" }}>{rowHeader}</th>
                {/* the cells are lines of text, left-aligned: their period heading sits over the start of the text */}
                {columns.map((c) => (
                  <th key={c.no} className="l">
                    {c.no}
                    {c.time && (
                      <>
                        <br />
                        {c.time}
                      </>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td>{i + 1}</td>
                <th style={timingRow ? undefined : { fontWeight: 400 }}>
                  {r.label}
                  {r.sub && <span style={{ display: "block", fontWeight: 400, fontSize: "7pt" }}>{r.sub}</span>}
                </th>
                {columns.map((c, k) => (
                  <td key={c.no} className={timingRow ? "tt-print-small tt-c" : "tt-print-small"}>
                    {r.cells[k] ? r.cells[k]!.split("\n").map((line, j) => <span key={j}>{line}</span>) : timingRow ? "-" : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note && <p style={{ fontSize: "8pt" }}>{note}</p>}
    </div>
  );
}

/** Wraps printed pages: only this appears on paper. */
export function PrintArea({ children }: { children: ReactNode }) {
  return (
    <section className="mtb-print-area tt-print-only" aria-hidden="true">
      <style>{`@page { size: A4 landscape; margin: 8mm 8mm 11mm; ${footerBoxes()} }`}</style>
      {children}
    </section>
  );
}

/** Print after React has drawn the print-only content. */
export function printSoon() {
  window.setTimeout(() => window.print(), 80);
}

/**
 * Print on demand: the print pages mount only while printing (`what` says what to print) and go after it, instead of
 * a hidden copy of every timetable being rebuilt on every save (audit, 07-Dec-2026). The browser's own Print (Ctrl+P)
 * still prints the page's view: the pages for `onBrowserPrint` mount just before it prints.
 */
export function usePrintJob<T extends string | boolean>(onBrowserPrint: T) {
  const [job, setJob] = useState<{ what: T; fromButton: boolean } | null>(null);
  useEffect(() => {
    const before = () => flushSync(() => setJob((j) => j ?? { what: onBrowserPrint, fromButton: false }));
    const after = () => setJob(null);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [onBrowserPrint]);
  useEffect(() => {
    if (!job?.fromButton) return;
    // print once React has drawn the pages
    const t = window.setTimeout(() => window.print(), 80);
    return () => window.clearTimeout(t);
  }, [job]);
  return { printing: job !== null, what: job ? job.what : null, print: (what: T) => setJob({ what, fromButton: true }) };
}

/** Who can take a period: not away, no lesson then (by clock time), no other cover then; qualified teachers and lighter days first. */
export function freeTeachers(board: TimetableBoard, day: TimetableDay, period: number, opts: { subjectId?: string; away?: string[]; covers?: Array<{ substituteId: string; period: number; classSection?: string }>; classSection?: string } = {}) {
  const away = new Set(opts.away ?? []);
  const covers = opts.covers ?? [];
  const at = (cs: string | undefined, p: number) => (cs ? periodTime(board, cs, day, p) : undefined);
  const mine = at(opts.classSection, period);
  const overlaps = (cs: string | undefined, p: number) => {
    const t = at(cs, p);
    if (!mine || !t) return p === period;
    return toMinutes(t.start) < toMinutes(mine.end) && toMinutes(mine.start) < toMinutes(t.end);
  };
  return board.teachers
    .filter((t) => !away.has(t.id) && !board.slots.some((s) => s.teacherId === t.id && s.day === day && overlaps(s.classSection, s.period)) && !covers.some((c) => c.substituteId === t.id && overlaps(c.classSection, c.period)))
    .map((t) => {
      const lessons = countLessons(board.slots.filter((s) => s.teacherId === t.id && s.day === day));
      const covering = covers.filter((c) => c.substituteId === t.id).length;
      return { teacher: t, today: lessons + covering, covering, qualified: opts.subjectId ? t.subjectIds.includes(opts.subjectId) : false, full: lessons + covering >= t.maxPerDay };
    })
    .sort((a, b) => Number(a.full) - Number(b.full) || Number(b.qualified) - Number(a.qualified) || a.today - b.today || a.teacher.name.localeCompare(b.teacher.name));
}

export const slotsOf = (board: TimetableBoard, pred: (s: TimetableSlot) => boolean) => board.slots.filter(pred);

/* ------------------------------------------------------------------ Filters for the all-teachers views and slips */

export interface StaffFilter {
  /** Wing: a class level id ("lv-sec"), or "" for every wing. */
  level: string;
  gender: "" | "F" | "M";
  shift: "" | "MORNING" | "EVENING";
}

/**
 * Teachers of the chosen wing (class level) and shift, of the chosen gender: with a lesson in a section of that wing, or
 * of that wing on their staff record (change request 03-Dec-2026: staff lists by wing). Without a wing: every teacher
 * with lessons.
 */
export function filterTeachers(board: TimetableBoard, f: StaffFilter, idx?: Pick<BoardIndex, "ofTeacher"> | null): TimetableTeacher[] {
  const ok = new Set(board.sections.filter((s) => (!f.level || s.levelId === f.level) && (!f.shift || s.shift === f.shift)).map((s) => s.classSection));
  // with the board's index, only the teacher's own lessons are looked at (audit, 07-Dec-2026)
  const lessonsOf = (id: string) => (idx ? idx.ofTeacher(id) : board.slots.filter((s) => s.teacherId === id));
  return board.teachers.filter((t) => (!f.gender || t.gender === f.gender) && (lessonsOf(t.id).some((s) => ok.has(s.classSection)) || (!!f.level && !f.shift && !!t.levelIds?.includes(f.level))));
}

/** Is the teacher of this wing (staff record or classes taught)? Every teacher is when the server sends no wings. */
export const inWing = (t: TimetableTeacher, wing: string) => !wing || !t.levelIds || t.levelIds.includes(wing);

/** The wings (class levels) of the campus's sections, for wing pickers. */
export const wingOptions = (board: TimetableBoard) => [...new Map(board.sections.map((s) => [s.levelId, s.level])).entries()].filter(([id]) => id).map(([value, label]) => ({ value, label }));

/** Levels and shifts that have sections at this campus. */
export function boardLevels(board: TimetableBoard) {
  const levels = [...new Map(board.sections.map((s) => [s.levelId, s.level])).entries()].filter(([id]) => id).map(([value, label]) => ({ value, label }));
  const shifts = [...new Set(board.sections.map((s) => s.shift))];
  return { levels, shifts };
}

export function StaffFilters({ board, value, onChange }: { board: TimetableBoard; value: StaffFilter; onChange: (f: StaffFilter) => void }) {
  const { levels, shifts } = boardLevels(board);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Select label="Wing" value={value.level} onChange={(e) => onChange({ ...value, level: e.target.value })} options={[{ value: "", label: "All wings" }, ...levels]} />
      <Select
        label="Teachers"
        value={value.gender}
        onChange={(e) => onChange({ ...value, gender: e.target.value as StaffFilter["gender"] })}
        options={[
          { value: "", label: "Men and women" },
          { value: "F", label: "Women" },
          { value: "M", label: "Men" },
        ]}
      />
      {shifts.length > 1 && (
        <Select
          label="Class time"
          value={value.shift}
          onChange={(e) => onChange({ ...value, shift: e.target.value as StaffFilter["shift"] })}
          options={[
            { value: "", label: "Morning and evening" },
            { value: "MORNING", label: "Morning" },
            { value: "EVENING", label: "Evening" },
          ]}
        />
      )}
    </div>
  );
}
