import { ApiError, attendanceApi, attendanceQueries, can, SCHOOL_EVENT_KIND_LABEL, type CalendarLevel, type CampusScope, type SchoolEvent, type SchoolEventBody, type SchoolEventKind } from "@mtb/api";
import { daysBetween, formatCount, formatDate, formatLongDate, formatSession } from "@mtb/domain";
import { Banner, Button, ConfirmDialog, DataTable, DatePicker, EmptyState, IconButton, Input, Panel, Segmented, Select, SidePanel, Skeleton, StatCard, StatusBadge, Switch, Textarea, Urdu, useToast, type Column } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties, type ReactNode } from "react";
import { z } from "zod";
import { campusLabel } from "../../app/shell/campus";
import { useCan, useCtx, useReadOnly, useSessionUser } from "../../app/session";
import { AttendanceShell, errorText, KpiPlaceholders, monthLabel, monthsBetween, PrintSheet, QueryError, usePrintOnDemand, useToday } from "./shared";

const KINDS: SchoolEventKind[] = ["HOLIDAY", "VACATION", "OFFDAY", "PREP", "EXAM", "EVENT"];
/** Kinds that mean "no classes": chosen, they switch "close registers" on. */
const NO_SCHOOL: SchoolEventKind[] = ["HOLIDAY", "VACATION", "OFFDAY", "PREP"];
/** Who an entry is for: one class, one wing, or every class of the campus. */
const forLabel = (e: Pick<SchoolEvent, "classSection" | "levelName">) => e.classSection ?? e.levelName ?? "All classes";
/** The same in a sentence: "7-B", "Primary wing", "All classes" (Coming up, the Next tile). */
const forText = (e: Pick<SchoolEvent, "classSection" | "levelName">) => e.classSection ?? (e.levelName ? `${e.levelName} wing` : "All classes");
/** A wing's entry carries the wing's name where entries of several wings are shown together. */
const chipText = (e: SchoolEvent) => (e.levelName ? `${e.levelName}: ${e.name}` : e.name);
/** The entries of one wing's calendar: its own and those for every class. "" = everything on the campus calendar. */
const forWing = (events: SchoolEvent[], wing: string) => (wing ? events.filter((e) => !e.classSection && (!e.level || e.level === wing)) : events);
/** Does the entry close the day for everyone looking at this calendar (the whole campus, or the chosen wing)? */
const closesAll = (e: SchoolEvent, wing: string) => e.closesRegisters && !e.classSection && (wing !== "" || !e.level);
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (e: Pick<SchoolEvent, "from" | "to">) => daysBetween(e.from, e.to) + 1;
/** The server says whether an entry is locked (started and closing registers, or from the old system). */
const locked = (e: SchoolEvent, today: string) => e.locked ?? (e.closesRegisters && e.from <= today);
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The fields the calendar endpoints take (not the entry's id, author or lock). */
const bodyOf = (e: SchoolEvent): SchoolEventBody => ({
  campus: e.campus,
  session: e.session,
  from: e.from,
  to: e.to,
  kind: e.kind,
  name: e.name,
  nameUr: e.nameUr ?? "",
  closesRegisters: e.closesRegisters,
  note: e.note ?? "",
  level: e.level ?? "",
});
/** `level` is sent only when a wing is chosen (no wing: the entry is for every class). */
const toSend = ({ level, ...rest }: SchoolEventBody): SchoolEventBody => (level ? { ...rest, level } : rest);

function sessionMonthList(session: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? session : session + 1;
    out.push(`${y}-${pad(m)}`);
  }
  return out;
}

function KindLabel({ kind }: { kind: SchoolEventKind }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`att-kind-dot k-${kind}`} aria-hidden="true" />
      {SCHOOL_EVENT_KIND_LABEL[kind]}
    </span>
  );
}

/**
 * One month, Monday to Sunday, edge to edge in its panel: a week to a row, the days of the months before and after
 * shown faintly so every week is whole, weekly days off shaded, today's date in a circle, and each entry as a chip
 * in its kind's colours (a chip opens the entry).
 */
function MonthGrid({ month, events, wing, weeklyOff, today, onPick }: { month: string; events: SchoolEvent[]; wing: string; weeklyOff: number[]; today: string; onPick: (e: SchoolEvent) => void }) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const daysBefore = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const trail = (7 - ((lead + days) % 7)) % 7;
  const cells: ReactNode[] = [
    ...Array.from({ length: lead }, (_, i) => (
      <div key={`p${i}`} className="att-cal-day is-out" aria-hidden="true">
        <span className="d">{daysBefore - lead + 1 + i}</span>
      </div>
    )),
    ...Array.from({ length: days }, (_, i) => {
      const date = `${month}-${pad(i + 1)}`;
      const weekday = (((lead + i) % 7) + 1) % 7;
      const off = weeklyOff.includes(weekday);
      const here = events.filter((e) => e.from <= date && date <= e.to);
      const closed = here.some((e) => closesAll(e, wing));
      return (
        <div
          key={date}
          role="gridcell"
          aria-current={date === today ? "date" : undefined}
          aria-label={`${formatLongDate(date)}${date === today ? ", today" : ""}${here.length ? `: ${here.map(chipText).join(", ")}${closed ? " (no school)" : ""}` : off ? `: ${WEEKDAY_NAMES[weekday]}, weekly day off` : ""}`}
          className={`att-cal-day ${off ? "is-sun" : ""} ${closed ? "is-closed" : ""} ${date === today ? "is-today" : ""}`}
        >
          <span className="d">{i + 1}</span>
          {here.map((e) => (
            <button key={e.id} type="button" className={`att-chip k-${e.kind}`} title={`${chipText(e)} · ${SCHOOL_EVENT_KIND_LABEL[e.kind]}${e.closesRegisters ? " · no school" : ""}`} onClick={() => onPick(e)}>
              {chipText(e)}
            </button>
          ))}
        </div>
      );
    }),
    ...Array.from({ length: trail }, (_, i) => (
      <div key={`n${i}`} className="att-cal-day is-out" aria-hidden="true">
        <span className="d">{i + 1}</span>
      </div>
    )),
  ];
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  return (
    <div className="att-month att-cal" role="grid" aria-label={`School calendar, ${monthLabel(month)}`}>
      <div role="row">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="att-cal-wd" role="columnheader">
            {d}
          </div>
        ))}
      </div>
      {weeks.map((week, w) => (
        <div key={w} role="row">
          {week}
        </div>
      ))}
    </div>
  );
}

/**
 * The kind that colours a day: a day closed for everyone on this calendar first, else whatever is on it (with all
 * wings shown, a wing's own day too; one class's day off is left to the month view), by kind: holiday, vacation, off
 * day, prep leave, then exams and events.
 */
const DAY_ORDER: SchoolEventKind[] = ["HOLIDAY", "VACATION", "OFFDAY", "PREP", "EXAM", "EVENT"];
function dayKind(here: SchoolEvent[], wing: string): SchoolEventKind | null {
  const closing = here.filter((e) => closesAll(e, wing));
  const pool = closing.length ? closing : here.filter((e) => !e.classSection);
  return DAY_ORDER.find((k) => pool.some((e) => e.kind === k)) ?? null;
}

function Legend({ weeklyOff }: { weeklyOff: number[] }) {
  return (
    <ul className="att-legend">
      {KINDS.map((k) => (
        <li key={k}>
          <KindLabel kind={k} />
        </li>
      ))}
      <li>
        <span className="inline-flex items-center gap-2">
          <span className="att-kind-dot k-OFF" aria-hidden="true" />
          {weeklyOff.length ? `Weekly day off (${weeklyOff.map((d) => WEEKDAY_NAMES[d]).join(", ")})` : "Weekly day off"}
        </span>
      </li>
    </ul>
  );
}

/**
 * The whole session at a glance, a small grid per month with every day coloured by what it is (change request
 * 03-Dec-2026): on the screen, and on the printed academic calendar.
 */
function YearGrid({ months, events, wing, weeklyOff, today, onMonth }: { months: string[]; events: SchoolEvent[]; wing: string; weeklyOff: number[]; today?: string; onMonth?: (m: string) => void }) {
  return (
    <div className="att-year">
      {months.map((month) => {
        const [y, m] = month.split("-").map(Number) as [number, number];
        const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
        const inMonth = events.filter((e) => e.from <= `${month}-31` && e.to >= `${month}-01`);
        return (
          <section key={month} className="att-ym" aria-label={monthLabel(month)}>
            {onMonth ? (
              <button type="button" className="att-ym-title" onClick={() => onMonth(month)} title={`Open ${monthLabel(month)}`}>
                {monthLabel(month)}
              </button>
            ) : (
              <div className="att-ym-title">{monthLabel(month)}</div>
            )}
            <div className="att-ym-grid">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i} className="att-yd is-head" aria-hidden="true">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`p${i}`} className="att-yd is-pad" aria-hidden="true" />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const date = `${month}-${pad(i + 1)}`;
                const weekday = (((lead + i) % 7) + 1) % 7;
                const here = inMonth.filter((e) => e.from <= date && date <= e.to);
                const kind = dayKind(here, wing);
                const off = weeklyOff.includes(weekday);
                const what = here.length ? here.map(chipText).join(", ") : off ? "Weekly day off" : "";
                return (
                  <span key={date} className={`att-yd ${kind ? `k-${kind}` : off ? "k-OFF" : ""} ${date === today ? "is-today" : ""}`} title={what ? `${formatDate(date)}: ${what}` : formatDate(date)}>
                    {i + 1}
                  </span>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const schema = z
  .object({
    name: z.string().trim().min(3, { error: "Give the day a name, such as “Iqbal Day”." }),
    from: z.string({ error: "Choose the first day." }).min(10, { error: "Choose the first day." }),
    to: z.string({ error: "Choose the last day." }).min(10, { error: "Choose the last day." }),
  })
  .refine((v) => v.to >= v.from, { path: ["to"], error: "The last day is before the first day." });

type Draft = SchoolEventBody;

function EventForm({ event, draftCampus, draftLevel, levels, canAll, onClose }: { event: SchoolEvent | "new" | null; draftCampus: CampusScope; draftLevel: string; levels: CalendarLevel[]; canAll: boolean; onClose: () => void }) {
  const ctx = useCtx();
  const toast = useToast();
  const qc = useQueryClient();
  const readOnly = useReadOnly();
  const canManage = useCan("attendance.calendar");
  const today = useToday();
  const existing = event && event !== "new" ? event : null;
  const blank: Draft = { campus: draftCampus, session: ctx.session, from: "", to: "", kind: "HOLIDAY", name: "", nameUr: "", closesRegisters: true, note: "", level: draftCampus === "ALL" ? "" : draftLevel };
  const [draft, setDraft] = useState<Draft>(existing ? bodyOf(existing) : blank);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isLocked = !!existing && locked(existing, today);
  const editable = canManage && !readOnly && !isLocked;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const done = (title: string, message: string) => {
    void qc.invalidateQueries({ queryKey: ["attendance"] });
    toast({ title, message });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => (existing ? attendanceApi.updateEvent(existing.id, toSend(draft)) : attendanceApi.createEvent(toSend(draft))),
    onSuccess: (e) =>
      done(
        existing ? `${e.name} updated` : `${e.name} added`,
        e.closesRegisters
          ? `Registers ${e.classSection ? `of ${e.classSection} ` : e.levelName ? `of ${e.levelName} ` : ""}are closed ${e.to !== e.from ? `from ${formatDate(e.from)} to ${formatDate(e.to)}` : `on ${formatDate(e.from)}`}; teachers see “No attendance today”.`
          : "Registers stay open on these days.",
      ),
    onError: (e) => {
      if (e instanceof ApiError && e.field) setErrors({ [e.field]: e.message });
    },
  });
  const remove = useMutation({
    mutationFn: () => attendanceApi.deleteEvent(existing!.id),
    onSuccess: () => done(`${existing!.name} removed`, "The days are school days again."),
  });

  const submit = () => {
    const parsed = schema.safeParse(draft);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate();
  };

  return (
    <SidePanel
      open={event !== null}
      onClose={onClose}
      title={existing ? existing.name : "Add a day to the calendar"}
      description={
        existing
          ? `${formatDate(existing.from)}${existing.to !== existing.from ? ` to ${formatDate(existing.to)}` : ""} · ${existing.campus === "ALL" ? "All campuses" : campusLabel(existing.campus)} · ${forLabel(existing)}`
          : "Holidays, vacations, off days and prep leave close registers; exams and events can keep them open."
      }
      footer={
        editable ? (
          <>
            {existing ? (
              <Button variant="danger-quiet" icon="trash" onClick={() => setConfirmDelete(true)}>
                Remove
              </Button>
            ) : (
              <Button variant="quiet" onClick={onClose}>
                Cancel
              </Button>
            )}
            <Button variant="primary" icon="check" loading={save.isPending} loadingLabel="Saving…" onClick={submit}>
              {existing ? "Save changes" : "Add to calendar"}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      <div className="grid gap-4">
        {existing && isLocked && (
          <Banner tone="info" icon="lock" title="This entry can't be changed.">
            {existing.lockedReason ?? "Registers were closed for these days, so this entry can no longer be changed."}
          </Banner>
        )}
        {!canManage && <p className="m-0 text-small text-ink-muted">The principal or an admin keeps the calendar.</p>}
        <Input label="Name" required disabled={!editable} value={draft.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} placeholder="Iqbal Day" />
        <Input label="Name in Urdu" urdu disabled={!editable} value={draft.nameUr ?? ""} onChange={(e) => set({ nameUr: e.target.value })} help="Shown to parents in the portal." />
        <Select
          label="Kind"
          disabled={!editable}
          value={draft.kind}
          onChange={(e) => {
            const kind = e.target.value as SchoolEventKind;
            set({ kind, closesRegisters: NO_SCHOOL.includes(kind) ? true : draft.closesRegisters });
          }}
          options={KINDS.map((k) => ({ value: k, label: SCHOOL_EVENT_KIND_LABEL[k] }))}
        />
        <div className="grid grid-cols-2 gap-3">
          <DatePicker label="First day" required disabled={!editable} value={draft.from || null} today={today} onValueChange={(d) => set({ from: d ?? "", ...(d && (!draft.to || draft.to < d) ? { to: d } : {}) })} error={errors.from} />
          <DatePicker label="Last day" required disabled={!editable} value={draft.to || null} today={today} minDate={draft.from || undefined} onValueChange={(d) => set({ to: d ?? "" })} error={errors.to} />
        </div>
        {draft.from && draft.to && draft.to >= draft.from && <span className="text-small text-ink-muted">{daysIn(draft)} {daysIn(draft) === 1 ? "day" : "days"}</span>}
        <Switch label="No school: close registers on these days" disabled={!editable} checked={draft.closesRegisters} onChange={(e) => set({ closesRegisters: e.target.checked })} />
        <Select
          label="Applies to"
          disabled={!editable || !canAll || ctx.campus === "ALL"}
          value={draft.campus === "ALL" ? "ALL" : "CAMPUS"}
          onChange={(e) => set(e.target.value === "ALL" ? { campus: "ALL", level: "" } : { campus: ctx.campus as CampusScope })}
          options={[
            ...(ctx.campus !== "ALL" ? [{ value: "CAMPUS", label: campusLabel(ctx.campus) }] : []),
            { value: "ALL", label: "All campuses", disabled: !canAll },
          ]}
          help={canAll ? undefined : "Only head office can add a day for every campus."}
        />
        {existing?.classSection ? (
          <p className="m-0 text-small text-ink-muted">For {existing.classSection} only: a day off marked from the class's register.</p>
        ) : (
          levels.length > 0 && (
            <Select
              label="For"
              disabled={!editable || draft.campus === "ALL"}
              value={draft.campus === "ALL" ? "" : (draft.level ?? "")}
              onChange={(e) => set({ level: e.target.value })}
              options={[{ value: "", label: "All classes" }, ...levels.map((l) => ({ value: l.id, label: `${l.name} wing only` }))]}
              error={errors.level}
              help={draft.campus === "ALL" ? "A day for every campus is for every class." : draft.level ? "Only this wing's classes are closed or shown the day; staff days stay as they are." : undefined}
            />
          )
        )}
        <Textarea label="Note" disabled={!editable} rows={2} value={draft.note ?? ""} onChange={(e) => set({ note: e.target.value })} help="For example: “Date depends on the moon sighting.”" />
        {save.isError && !(save.error instanceof ApiError && save.error.field) && (
          <Banner tone="danger" title="Not saved.">
            {errorText(save.error)}
          </Banner>
        )}
      </div>
      {existing && (
        <ConfirmDialog
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => remove.mutate()}
          tone="danger"
          title={`Remove ${existing.name}?`}
          message={existing.closesRegisters ? "These days become school days again: registers open and teachers are expected to mark them." : "The entry is removed from the calendar."}
          confirmLabel="Remove"
          loading={remove.isPending}
          error={remove.isError ? errorText(remove.error) : undefined}
        />
      )}
    </SidePanel>
  );
}

/**
 * Public holidays, vacations, off days, prep leave, exams and school events, for the whole campus or one wing.
 * Days without school close the registers of the classes they are for. Month, year (colour-coded) and list views;
 * "Print calendar" prints the year on one landscape page with the list of days behind it.
 */
export function CalendarPage() {
  const ctx = useCtx();
  const user = useSessionUser();
  const readOnly = useReadOnly();
  const canManage = useCan("attendance.calendar");
  const canAll = can(user, "attendance.calendar", "ALL");
  const today = useToday();
  const q = useQuery(attendanceQueries.calendar(ctx));
  const data = q.data;
  // The session's months from its real dates (April–March until the calendar answers).
  const months = data ? monthsBetween(data.starts, data.ends) : sessionMonthList(ctx.session);
  const [view, setView] = useState("month");
  // The calendar of one wing (its own entries and those for every class), or everything at the campus.
  const levels = ctx.campus === "ALL" ? [] : (data?.levels ?? []);
  const [wingPicked, setWing] = useState("");
  const wing = levels.some((l) => l.id === wingPicked) ? wingPicked : "";
  const wingName = levels.find((l) => l.id === wing)?.name;
  const [picked, setMonth] = useState<string | null>(null);
  const month = picked && months.includes(picked) ? picked : !readOnly && months.includes(today.slice(0, 7)) ? today.slice(0, 7) : months[0]!;
  const [open, setOpen] = useState<SchoolEvent | "new" | null>(null);
  const events = forWing(data?.events ?? [], wing);
  // The campus's weekly days off (Sunday until the server sends them).
  const weeklyOff = data?.weeklyOff ?? [0];
  const at = months.indexOf(month);
  const upcoming = events.filter((e) => e.to >= today).slice(0, 4);
  const next = upcoming[0];
  /** "today" (also for an entry already running), "tomorrow", "in 12 days". */
  const whenText = (e: SchoolEvent) => {
    const n = e.from > today ? daysBetween(today, e.from) : 0;
    return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
  };
  const closedDays = events.filter((e) => closesAll(e, wing) && e.kind !== "EXAM").reduce((a, e) => a + daysIn(e), 0);
  const sessionText = data ? formatSession(ctx.session) : "";
  const printer = usePrintOnDemand();
  const scopeText = `${ctx.campus === "ALL" ? "All campuses" : campusLabel(ctx.campus)} · ${wingName ? `${wingName} wing` : "All classes"}`;

  const columns: Array<Column<SchoolEvent>> = [
    {
      key: "from",
      header: "Dates",
      width: 230,
      render: (e) => (
        <span className="mtb-num">
          {formatDate(e.from)}
          {e.to !== e.from && ` to ${formatDate(e.to)}`}
        </span>
      ),
    },
    {
      key: "name",
      header: "Day",
      render: (e) => (
        <span className="grid">
          <span className="mtb-cell-primary">{e.name}</span>
          {e.nameUr && (
            <Urdu size="small" className="text-ink-muted">
              {e.nameUr}
            </Urdu>
          )}
        </span>
      ),
    },
    { key: "kind", header: "Kind", width: 150, render: (e) => <KindLabel kind={e.kind} /> },
    { key: "campus", header: "Campus", width: 150, render: (e) => (e.campus === "ALL" ? "All campuses" : campusLabel(e.campus)) },
    { key: "for", header: "For", width: 150, render: (e) => forLabel(e) },
    { key: "closes", header: "Registers", width: 130, render: (e) => (e.closesRegisters ? <StatusBadge status="holiday">Closed</StatusBadge> : <StatusBadge status="success">Open</StatusBadge>) },
    { key: "days", header: "Days", align: "right", width: 70, render: (e) => <span className="mtb-num">{daysIn(e)}</span> },
  ];

  return (
    <AttendanceShell
      title="School calendar"
      actions={
        <>
          <Button icon="printer" disabled={!data} onClick={printer.print}>
            Print calendar
          </Button>
          {canManage && !readOnly && (
            <Button variant="primary" icon="plus" onClick={() => setOpen("new")}>
              Add a day
            </Button>
          )}
        </>
      }
    >
      {q.isError && <QueryError what="The school calendar" error={q.error} onRetry={() => void q.refetch()} />}
      <div className="att-kpis">
        {!data && q.isError ? (
          <KpiPlaceholders labels={[readOnly ? "School days in the session" : "School days so far", "School days left", "Days without school", "Next"]} foot="Not loaded" />
        ) : !data ? (
          [0, 1, 2, 3].map((i) => <StatCard key={i} label="" loading />)
        ) : (
          <>
            <div style={{ "--i": 0 } as CSSProperties}>
              <StatCard label={readOnly ? "School days in the session" : "School days so far"} icon="checkSquare" value={formatCount(data.schoolDaysSoFar)} foot={`Session ${formatDate(data.starts)} to ${formatDate(data.ends)}`} />
            </div>
            <div style={{ "--i": 1 } as CSSProperties}>
              <StatCard
                label="School days left"
                icon="clock"
                tone="info"
                value={formatCount(data.schoolDaysLeft)}
                foot={`Minus ${weeklyOff.length ? weeklyOff.map((d) => `${WEEKDAY_NAMES[d]}s`).join(" and ") : "weekly days off"} and closed days`}
              />
            </div>
            <div style={{ "--i": 2 } as CSSProperties}>
              <StatCard label="Days without school" icon="calendar" tone="danger" value={formatCount(closedDays)} foot={wingName ? `For the ${wingName} wing: holidays, vacations, off days` : "Holidays, vacations, off days and closed events"} />
            </div>
            <div style={{ "--i": 3 } as CSSProperties}>
              <StatCard
                label="Next"
                icon="arrowRight"
                tone="warning"
                value={
                  next ? (
                    <span className="att-stat-name" title={`${next.name}: ${formatDate(next.from)}${next.to !== next.from ? ` to ${formatDate(next.to)}` : ""}`}>
                      {next.name}
                    </span>
                  ) : (
                    "—"
                  )
                }
                foot={next ? `${forText(next)} · ${whenText(next)}` : "Nothing else this session"}
              />
            </div>
          </>
        )}
      </div>

      <div className="att-grid-2">
        <Panel
          id="att-cal"
          rise={1}
          flush={view !== "year" && !!data}
          title={view === "month" ? monthLabel(month) : `All of ${sessionText || "the session"}`}
          description={
            ctx.campus === "ALL"
              ? "Days for every campus. Choose a campus to see its own events and its wings."
              : wingName
                ? `${campusLabel(ctx.campus)}, ${wingName} wing: its own days and those for every class.`
                : `${campusLabel(ctx.campus)}, including days set for every campus and for one wing or class.`
          }
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {levels.length > 0 && (
                <Select inline label="Wing" value={wing} onChange={(e) => setWing(e.target.value)} options={[{ value: "", label: "All wings" }, ...levels.map((l) => ({ value: l.id, label: l.name }))]} />
              )}
              {view === "month" && (
                <>
                  <span className="inline-flex gap-1">
                    <IconButton variant="secondary" size="sm" icon="chevronLeft" label="Previous month" disabled={at <= 0} onClick={() => setMonth(months[at - 1]!)} />
                    <IconButton variant="secondary" size="sm" icon="chevronRight" label="Next month" disabled={at >= months.length - 1} onClick={() => setMonth(months[at + 1]!)} />
                  </span>
                </>
              )}
              <Segmented size="sm" aria-label="View" value={view} onChange={setView} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }, { value: "list", label: "List" }]} />
            </div>
          }
        >
          {!data && q.isError ? (
            <EmptyState
              icon="alertCircle"
              title="The calendar couldn't be loaded"
              description="The message at the top of the page says why."
              action={
                <Button size="sm" variant="secondary" icon="refresh" onClick={() => void q.refetch()}>
                  Try again
                </Button>
              }
            />
          ) : !data ? (
            <Skeleton height={420} />
          ) : view === "month" ? (
            <MonthGrid month={month} events={events} wing={wing} weeklyOff={weeklyOff} today={today} onPick={setOpen} />
          ) : view === "year" ? (
            <div className="grid gap-4">
              <YearGrid
                months={months}
                events={events}
                wing={wing}
                weeklyOff={weeklyOff}
                today={today}
                onMonth={(m) => {
                  setMonth(m);
                  setView("month");
                }}
              />
              <Legend weeklyOff={weeklyOff} />
            </div>
          ) : (
            <DataTable caption="School calendar" columns={columns} rows={events} rowKey="id" onRowClick={setOpen} maxHeight={560} empty={<EmptyState icon="calendar" title="Nothing on the calendar" description="Add public holidays, vacations and school events." />} />
          )}
        </Panel>

        <Panel id="att-cal-next" rise={2} title="Coming up" description="Teachers see “No attendance today” on closed days, and parents see the day in the portal.">
          {upcoming.length === 0 ? (
            <EmptyState icon="calendar" title="Nothing coming up" />
          ) : (
            <ul className="att-next">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <span className={`att-day-tile k-${e.kind}`} aria-hidden="true">
                    <b>{e.from.slice(8)}</b>
                    <span>{formatDate(e.from).slice(3, 6)}</span>
                  </span>
                  <button type="button" onClick={() => setOpen(e)}>
                    <span className="sr-only">
                      {formatLongDate(e.from)}
                      {e.to !== e.from ? ` to ${formatLongDate(e.to)}` : ""}:{" "}
                    </span>
                    <span className="att-next-name">{e.name}</span>
                    <span className="att-next-line">
                      {SCHOOL_EVENT_KIND_LABEL[e.kind]} · {forText(e)} · {daysIn(e)} {daysIn(e) === 1 ? "day" : "days"} · {e.closesRegisters ? "no school" : "registers open"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ul className="att-next-key" aria-label="Kinds of day">
            {KINDS.map((k) => (
              <li key={k}>
                <KindLabel kind={k} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {open !== null && <EventForm key={open === "new" ? "new" : open.id} event={open} draftCampus={ctx.campus} draftLevel={wing} levels={levels} canAll={canAll} onClose={() => setOpen(null)} />}
      {data && printer.printing && (
        <PrintSheet landscape ruled title={<span className="att-year-title">{`Academic calendar ${sessionText}`}</span>} scope={scopeText} signatures={[]}>
          <YearGrid months={months} events={events} wing={wing} weeklyOff={weeklyOff} />
          <Legend weeklyOff={weeklyOff} />
          <table className="att-year-list">
            <thead>
              <tr>
                <th className="w-dates">Dates</th>
                <th>Day</th>
                <th className="w-kind">Kind</th>
                <th className="w-for">For</th>
                <th className="c w-reg">Registers</th>
                <th className="c w-days">Days</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="n">
                    {formatDate(e.from)}
                    {e.to !== e.from && ` to ${formatDate(e.to)}`}
                  </td>
                  <td>{e.name}</td>
                  <td>
                    <KindLabel kind={e.kind} />
                  </td>
                  <td>{e.campus === "ALL" && ctx.campus !== "ALL" ? "All campuses" : forLabel(e)}</td>
                  <td className="c">{e.closesRegisters ? "Closed" : "Open"}</td>
                  <td className="c n">{daysIn(e)}</td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td className="c" colSpan={6}>
                    Nothing on the calendar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </PrintSheet>
      )}
    </AttendanceShell>
  );
}
