import { ApiError, bellDay, clockTime, fromMinutes, periodsInWeek, ruleBreaks, SEASON_LABEL, timetableApi, timetableQueries, toMinutes, type BellDay, type BellDayRule, type BellSchedule, type BellScheduleBody, type CampusCode, type PeriodsInUseDetails, type TimetableSeason } from "@mtb/api";
import { formatDateTime } from "@mtb/domain";
import { Banner, Button, buttonClassName, Checkbox, ConfirmDialog, cx, Icon, IconButton, Input, Modal, Panel, Segmented, Select, Skeleton, StatusBadge, useToast } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { z } from "zod";
import { campusLabel } from "../../app/shell/campus";
import { RequireSingleCampus } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { BreaksTable, errorText, QueryError, TimetableShell, useBoard, useCanEdit, type BreakRow } from "./shared";

// Change request 03-Dec-2026 (Module 05): 2 to 16 periods of 15 to 90 minutes (the old timetables had 12-14 periods of
// 20-30 minutes) and up to 4 more breaks a day, each after any period. The server checks the same.
const rule = (label: string, maxPeriods: number) =>
  z
    .object({
      periodMins: z.number({ error: `${label}: enter minutes.` }).int().min(15, { error: `${label}: a period must be at least 15 minutes.` }).max(90, { error: `${label}: a period can be up to 90 minutes.` }),
      periods: z.number({ error: `${label}: enter the number of periods.` }).int().min(2, { error: `${label}: at least 2 periods.` }).max(maxPeriods, { error: `${label}: at most ${maxPeriods} periods.` }),
      breakAfter: z.number().int().min(1, { error: "The break comes after period 1 at the earliest." }),
      breakMins: z.number().int().min(0).max(60, { error: "The break can be up to 60 minutes." }),
      extraBreaks: z
        .array(z.object({ after: z.number({ error: `${label}: choose the period a break follows.` }).int(), mins: z.number({ error: `${label}: enter the break's minutes.` }).int() }))
        .max(4, { error: `${label}: a day can have up to 5 breaks.` })
        .optional(),
    })
    .refine((r) => r.breakAfter < r.periods, { path: ["breakAfter"], error: `${label}: the break must come before the last period.` })
    .refine((r) => (r.extraBreaks ?? []).every((b) => b.after >= 1 && b.after < r.periods), { path: ["extraBreaks"], error: `${label}: a break must come after a period from 1 to the last but one.` })
    .refine((r) => (r.extraBreaks ?? []).every((b) => b.mins >= 5 && b.mins <= 60), { path: ["extraBreaks"], error: `${label}: a break can be 5 to 60 minutes long.` })
    .refine((r) => {
      const at = [...(r.breakMins > 0 ? [r.breakAfter] : []), ...(r.extraBreaks ?? []).map((b) => b.after)];
      return new Set(at).size === at.length;
    }, { path: ["extraBreaks"], error: `${label}: two breaks can't come after the same period.` });

const isEvening = (v: { assemblyStart: string }) => /^\d{2}:\d{2}$/.test(v.assemblyStart) && toMinutes(v.assemblyStart) >= 12 * 60;

/**
 * The checks of a timings change. As on the server, a closing time no later than the saved one passes (timings brought
 * over from the old software, such as a Friday that closes at 02:30 PM, could otherwise never be changed at all).
 */
const schemaFor = (saved: BellSchedule) => {
  const savedNormalOff = toMinutes(bellDay(saved, saved.normal).offTime);
  const savedFridayOff = toMinutes(bellDay(saved, saved.friday).offTime);
  return z
    .object({
      name: z.string().trim().min(3, { error: "Give the timings a name of at least 3 letters." }),
      assemblyStart: z.string().regex(/^\d{2}:\d{2}$/, { error: "Enter a time such as 07:45." }),
      assemblyMins: z.number().int().min(0).max(45, { error: "Assembly can last up to 45 minutes." }),
      firstLectureStart: z.string().nullable(),
      normal: rule("Monday to Saturday", 16),
      friday: rule("Friday", 16),
    })
    .refine((v) => toMinutes(v.assemblyStart) >= 360 && toMinutes(v.assemblyStart) <= 840, { path: ["assemblyStart"], error: "Assembly must start between 06:00 AM and 02:00 PM." })
    .refine((v) => !v.firstLectureStart || (/^\d{2}:\d{2}$/.test(v.firstLectureStart) && toMinutes(v.firstLectureStart) >= toMinutes(v.assemblyStart) + v.assemblyMins && toMinutes(v.firstLectureStart) <= toMinutes(v.assemblyStart) + v.assemblyMins + 60), {
      path: ["firstLectureStart"],
      error: "Period 1 must start after assembly ends, and within an hour of it.",
    })
    .refine((v) => isEvening(v) || toMinutes(bellDay(v, v.friday).offTime) <= Math.max(toMinutes("12:30"), savedFridayOff), {
      path: ["friday", "periods"],
      error: "On Friday school must close by 12:30 PM for Jumu'ah. Shorten the periods or have fewer.",
    })
    .refine((v) => toMinutes(bellDay(v, v.normal).offTime) <= Math.max(toMinutes(isEvening(v) ? "19:00" : "15:00"), savedNormalOff), {
      path: ["normal", "periods"],
      error: "School would close too late. Shorten the periods or have fewer.",
    });
};

type Draft = Omit<BellScheduleBody, "rowVer">;

const draftOf = (s: BellSchedule): Draft => ({
  name: s.name,
  assemblyStart: s.assemblyStart,
  assemblyMins: s.assemblyMins,
  firstLectureStart: s.firstLectureStart,
  normal: { ...s.normal, extraBreaks: s.normal.extraBreaks ?? [] },
  friday: { ...s.friday, extraBreaks: s.friday.extraBreaks ?? [] },
});

/**
 * The day's times, Monday to Saturday beside Friday. With a caption (the boards' "How the day runs" / "The generated
 * day") the caption shows as the table's shaded heading strip; without one it is read out only (the printed sheet).
 */
export function Preview({ normal, friday, caption }: { normal: BellDay; friday: BellDay; caption?: string }) {
  const rows: Array<{ key: string; label: string; a: string; b: string; kind?: "break" | "off" }> = [];
  rows.push({ key: "as", label: "Assembly", a: clockTime(normal.assemblyStart), b: clockTime(friday.assemblyStart) });
  const n = Math.max(normal.periods.length, friday.periods.length);
  for (let i = 1; i <= n; i++) {
    const p = normal.periods.find((x) => x.no === i);
    const f = friday.periods.find((x) => x.no === i);
    rows.push({ key: `p${i}`, label: `Period ${i}`, a: p ? `${clockTime(p.start)} – ${clockTime(p.end)}` : "—", b: f ? `${clockTime(f.start)} – ${clockTime(f.end)}` : "—" });
    // every break after this period (a day can have several)
    const nb = normal.breaks?.find((x) => x.after === i);
    const fb = friday.breaks?.find((x) => x.after === i);
    if (nb || fb) rows.push({ key: `b${i}`, label: "Break", a: nb ? `${clockTime(nb.start)} – ${clockTime(nb.end)}` : "—", b: fb ? `${clockTime(fb.start)} – ${clockTime(fb.end)}` : "—", kind: "break" });
  }
  rows.push({ key: "off", label: "School closes", a: clockTime(normal.offTime), b: clockTime(friday.offTime), kind: "off" });
  return (
    <table className="tt-preview">
      <caption className={caption ? undefined : "mtb-sr-only"}>{caption ?? "Period times for Monday to Saturday and Friday"}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="mtb-sr-only">Period</span>
          </th>
          <th scope="col">Mon–Thu and Sat</th>
          <th scope="col">Friday</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.key} className={r.kind === "break" ? "is-break" : r.kind === "off" ? "is-off" : undefined} style={{ "--i": i } as CSSProperties}>
            <th scope="row">{r.label}</th>
            <td className="mtb-num">{r.a}</td>
            <td className="mtb-num">{r.b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The preview in its ruled box; beside the form on a wide page it stays in view while the form scrolls. */
export function PreviewCard({ caption, sticky, normal, friday }: { caption: string; sticky?: boolean; normal: BellDay; friday: BellDay }) {
  return (
    <div className={cx("tt-day-card", sticky && "is-sticky")}>
      <Preview caption={caption} normal={normal} friday={friday} />
    </div>
  );
}

const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

/**
 * The minutes a period must be for the day to end at `close`: (close - period 1 - every break) / periods, rounded down.
 * Null when the closing time comes too early.
 */
export function fitPeriodMins(start: { assemblyStart: string; assemblyMins: number; firstLectureStart: string | null }, r: BellDayRule, close: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(close) || !/^\d{2}:\d{2}$/.test(start.assemblyStart) || !(r.periods > 0)) return null;
  const afterAssembly = toMinutes(start.assemblyStart) + (Number.isNaN(start.assemblyMins) ? 0 : start.assemblyMins);
  const first = start.firstLectureStart && /^\d{2}:\d{2}$/.test(start.firstLectureStart) ? Math.max(afterAssembly, toMinutes(start.firstLectureStart)) : afterAssembly;
  const breaks = ruleBreaks(r).reduce((a, b) => a + b.mins, 0);
  const mins = Math.floor((toMinutes(close) - first - breaks) / r.periods);
  return mins > 0 ? mins : null;
}

function RuleFields({
  title,
  value,
  onChange,
  errors,
  prefix,
  disabled,
  start,
  note,
}: {
  title: string;
  value: BellDayRule;
  onChange: (r: BellDayRule) => void;
  errors: Record<string, string>;
  prefix: "normal" | "friday";
  disabled: boolean;
  /** Assembly and period 1, for fitting the periods to a closing time. */
  start: { assemblyStart: string; assemblyMins: number; firstLectureStart: string | null };
  /** A line beside Add a break (the board shows it on the first day only). */
  note?: string;
}) {
  const set = (k: keyof BellDayRule, v: string) => onChange({ ...value, [k]: num(v) });
  const extra = value.extraBreaks ?? [];
  const setExtra = (list: BellDayRule["extraBreaks"]) => onChange({ ...value, extraBreaks: list ?? [] });
  const [close, setClose] = useState("");
  const fit = close ? fitPeriodMins(start, value, close) : null;
  const id = useId();
  // Break 1 is the day's first break (its period and minutes, 0 minutes for none); breaks 2 to 5 are the more breaks.
  const afterError = errors[`${prefix}.breakAfter`];
  const minsError = errors[`${prefix}.breakMins`];
  const extraError = errors[`${prefix}.extraBreaks`];
  const breakErrors = [...new Set([afterError, minsError, extraError].filter((e): e is string => !!e))];
  const errId = `${id}-breaks`;
  const box = (n: number, what: string, v: number, onValue: (text: string) => void, invalid = false) => (
    <Input
      aria-label={`Break ${n}: ${what}`}
      aria-describedby={breakErrors.length ? errId : undefined}
      amount
      inputMode="numeric"
      disabled={disabled}
      value={Number.isNaN(v) ? "" : String(v)}
      onChange={(e) => onValue(e.target.value)}
      {...(invalid ? { inputClassName: "is-invalid", "aria-invalid": true } : {})}
    />
  );
  const removeButton = (label: string, onClick: () => void) => <IconButton icon="trash" variant="danger-quiet" className="tt-btn-flat" label={label} onClick={onClick} />;
  const rows: BreakRow[] = [
    {
      key: "first",
      name: "Break 1",
      cells: [box(1, "after period", value.breakAfter, (t) => set("breakAfter", t), !!afterError), box(1, "minutes", value.breakMins, (t) => set("breakMins", t), !!minsError)],
      // the first break goes by moving the next one up; on its own it stays, at 0 minutes for no break
      ...(!disabled && extra.length > 0
        ? {
            remove: removeButton(Number.isNaN(value.breakAfter) ? "Remove break 1" : `Remove the break after period ${value.breakAfter}`, () => {
              const [next, ...rest] = extra;
              if (next) onChange({ ...value, breakAfter: next.after, breakMins: next.mins, extraBreaks: rest });
            }),
          }
        : {}),
    },
    ...extra.map((b, i) => ({
      key: i,
      name: `Break ${i + 2}`,
      cells: [
        box(i + 2, "after period", b.after, (t) => setExtra(extra.map((x, k) => (k === i ? { ...x, after: num(t) } : x))), !!extraError),
        box(i + 2, "minutes", b.mins, (t) => setExtra(extra.map((x, k) => (k === i ? { ...x, mins: num(t) } : x))), !!extraError),
      ] as [ReactNode, ReactNode],
      ...(!disabled ? { remove: removeButton(Number.isNaN(b.after) ? `Remove break ${i + 2}` : `Remove the break after period ${b.after}`, () => setExtra(extra.filter((_, k) => k !== i))) } : {}),
    })),
  ];
  return (
    <div className="tt-grp">
      <h3>{title}</h3>
      <Input label="Minutes a period" amount inputMode="numeric" disabled={disabled} value={Number.isNaN(value.periodMins) ? "" : String(value.periodMins)} onChange={(e) => set("periodMins", e.target.value)} error={errors[`${prefix}.periodMins`]} />
      <Input label="Periods" amount inputMode="numeric" disabled={disabled} value={Number.isNaN(value.periods) ? "" : String(value.periods)} onChange={(e) => set("periods", e.target.value)} error={errors[`${prefix}.periods`]} />
      <fieldset className="tt-grp-wide tt-breaks">
        <legend className="mtb-label">
          Breaks<span className="mtb-sr-only">, {title}</span>
        </legend>
        <BreaksTable label={`Breaks, ${title}`} columns={["After period", "Minutes"]} rows={rows} />
        {breakErrors.length > 0 && (
          <div className="mtb-error tt-breaks-error" id={errId} role="alert">
            <Icon name="alertCircle" />
            <span>{breakErrors.join(" ")}</span>
          </div>
        )}
        {!disabled && (extra.length < 4 || note) && (
          <div className="tt-brk-foot">
            {extra.length < 4 && (
              <Button size="sm" icon="plus" onClick={() => setExtra([...extra, { after: Math.min(Math.max(1, value.periods - 1), (extra[extra.length - 1]?.after ?? value.breakAfter) + 2), mins: 10 }])}>
                Add a break
              </Button>
            )}
            {note && <span className="text-small text-ink-muted">{note}</span>}
          </div>
        )}
      </fieldset>
      {!disabled && (
        <div className="tt-grp-wide tt-fit">
          <Input label="Fit the periods to a closing time" type="time" inputClassName="tt-fit-time" value={close} onChange={(e) => setClose(e.target.value)} aria-describedby={`${id}-close-help`} />
          <Button disabled={!fit} onClick={() => fit && onChange({ ...value, periodMins: fit })}>
            Use {fit ?? "—"} minutes
          </Button>
          <p className={cx("mtb-help", fit && "is-ok")} id={`${id}-close-help`}>
            {close ? (fit ? `Periods of ${fit} minutes end at ${clockTime(fromMinutes(toMinutes(bellDay(start, { ...value, periodMins: fit }).offTime)))}.` : "That is too early for these periods and breaks.") : "Give the time school closes: the minutes a period are worked out."}
          </p>
        </div>
      )}
    </div>
  );
}

/** The server's message; for lessons in periods the timings remove it names the classes to fix. */
function inUseText(e: unknown) {
  if (e instanceof ApiError && e.code === "PERIODS_IN_USE") {
    const d = e.details as PeriodsInUseDetails | undefined;
    return d && d.classes.length > 6 ? `${e.message} All classes: ${d.classes.join(", ")}.` : e.message;
  }
  return errorText(e);
}

function ScheduleEditor({ schedule, onSaved }: { schedule: BellSchedule; onSaved: () => void }) {
  const toast = useToast();
  const canEdit = useCanEdit();
  const [draft, setDraft] = useState<Draft>(draftOf(schedule));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const schema = useMemo(() => schemaFor(schedule), [schedule]);
  const valid = schema.safeParse(draft);
  const ok = valid.success;
  const normal = ok ? bellDay(draft, draft.normal) : bellDay(schedule, schedule.normal);
  const friday = ok ? bellDay(draft, draft.friday) : bellDay(schedule, schedule.friday);
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(schedule));
  const save = useMutation({
    mutationFn: () => timetableApi.saveSchedule(schedule.id, { ...draft, name: draft.name.trim(), firstLectureStart: draft.firstLectureStart || null, rowVer: schedule.rowVer }),
    onSuccess: (s) => {
      toast({ title: `${s.name} saved`, message: `School closes at ${clockTime(bellDay(s, s.normal).offTime)} (Friday ${clockTime(bellDay(s, s.friday).offTime)}). ${s.active ? `${s.sections.length} ${s.sections.length === 1 ? "class follows" : "classes follow"} these times now.` : ""}` });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.field) setErrors({ [e.field]: e.message });
    },
  });
  const conflict = save.error instanceof ApiError && save.error.code === "CONCURRENCY";
  const submit = () => {
    if (!valid.success) {
      const next: Record<string, string> = {};
      for (const i of valid.error.issues) next[i.path.join(".")] ??= i.message;
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate();
  };
  const disabled = !canEdit;
  return (
    <div className="tt-bell-body">
      <div className="tt-bell-form">
        <div className="tt-grp">
          <h3>Name and assembly</h3>
          <Input label="Name" disabled={disabled} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} error={errors.name} />
          <Input label="Assembly starts" type="time" disabled={disabled} value={draft.assemblyStart} onChange={(e) => setDraft({ ...draft, assemblyStart: e.target.value })} error={errors.assemblyStart} />
          <Input label="Assembly minutes" amount inputMode="numeric" disabled={disabled} value={Number.isNaN(draft.assemblyMins) ? "" : String(draft.assemblyMins)} onChange={(e) => setDraft({ ...draft, assemblyMins: num(e.target.value) })} error={errors.assemblyMins} />
          <Input
            label="Period 1 starts"
            type="time"
            disabled={disabled}
            value={draft.firstLectureStart ?? ""}
            onChange={(e) => setDraft({ ...draft, firstLectureStart: e.target.value || null })}
            {...(errors.firstLectureStart ? { error: errors.firstLectureStart } : { help: "Leave empty to start straight after assembly." })}
          />
        </div>
        <RuleFields
          title="Monday to Thursday and Saturday"
          prefix="normal"
          value={draft.normal}
          onChange={(normalRule) => setDraft({ ...draft, normal: normalRule })}
          errors={errors}
          disabled={disabled}
          start={draft}
          note="Up to 5 a day. 0 minutes on break 1 for no break."
        />
        <RuleFields title={isEvening(draft) ? "Friday" : "Friday (short day)"} prefix="friday" value={draft.friday} onChange={(fridayRule) => setDraft({ ...draft, friday: fridayRule })} errors={errors} disabled={disabled} start={draft} />
        {!ok && changed && (
          <Banner tone="warning" title="These timings don't work yet.">
            {valid.error.issues[0]?.message}
          </Banner>
        )}
        {conflict ? (
          <Banner
            tone="warning"
            title="Not saved: someone else changed these timings."
            actions={
              <Button size="sm" variant="secondary" icon="refresh" onClick={onSaved}>
                Reload
              </Button>
            }
          >
            {errorText(save.error)}
          </Banner>
        ) : (
          save.isError &&
          !(save.error instanceof ApiError && save.error.field) && (
            <Banner tone="danger" title="Not saved.">
              {inUseText(save.error)}
            </Banner>
          )
        )}
        {canEdit && (
          <div className="tt-save-row">
            <Button variant="primary" disabled={!changed} loading={save.isPending} loadingLabel="Saving…" onClick={submit}>
              Save timings
            </Button>
            <Button disabled={!changed || save.isPending} onClick={() => setDraft(draftOf(schedule))}>
              Undo changes
            </Button>
            <span className="mtb-num text-small text-ink-muted">
              {periodsInWeek(draft)} periods a week · last saved by {schedule.updatedBy}, {formatDateTime(schedule.updatedAt)}
            </span>
          </div>
        )}
      </div>
      <PreviewCard sticky caption={ok ? "How the day runs" : "Saved times (fix the fields to preview)"} normal={normal} friday={friday} />
    </div>
  );
}

/** Which classes follow these timings: a multi-select with Check all, as on the old Classes Timing Info screen. */
function SectionPicker({ schedule, all, onSaved }: { schedule: BellSchedule; all: BellSchedule[]; onSaved: () => void }) {
  const toast = useToast();
  const canEdit = useCanEdit();
  const board = useBoard();
  const labels = board.data?.sections.map((s) => s.classSection) ?? [];
  const levels = board.data ? [...new Map(board.data.sections.map((s) => [s.levelId, s.level])).entries()] : [];
  const [picked, setPicked] = useState<Set<string>>(new Set(schedule.sections));
  const [level, setLevel] = useState("");
  const shown = labels.filter((l) => !level || board.data?.sections.find((s) => s.classSection === l)?.levelId === level);
  const elsewhere = (l: string) => all.find((s) => s.id !== schedule.id && s.season === schedule.season && s.sections.includes(l));
  const changed = [...picked].sort().join() !== [...schedule.sections].sort().join();
  const save = useMutation({
    mutationFn: () => timetableApi.assignSections(schedule.id, { sections: [...picked], rowVer: schedule.rowVer }),
    onSuccess: (list) => {
      const mine = list.find((s) => s.id === schedule.id);
      toast({ title: `${schedule.name}: ${mine?.sections.length ?? picked.size} classes`, message: schedule.active ? "Their timetables, slips and the teachers' Teaching pages show these times now." : "They follow these times when the season is switched." });
      onSaved();
    },
  });
  const toggle = (l: string) => setPicked((p) => (p.has(l) ? new Set([...p].filter((x) => x !== l)) : new Set([...p, l])));
  const allShown = shown.length > 0 && shown.every((l) => picked.has(l));
  const someShown = shown.some((l) => picked.has(l));
  if (board.isError) return <QueryError what="The class list" error={board.error} onRetry={() => void board.refetch()} />;
  if (!board.data) return <Skeleton height={160} />;
  const readOnly = !canEdit;
  return (
    <div className="grid gap-4">
      {schedule.main ? (
        <p className="m-0 text-small text-ink-muted">
          The main timings: every class not put on other timings follows them ({schedule.sections.length} now). To move a class onto other timings, open those timings and tick it there. Ticking a class here brings it back from other timings.
        </p>
      ) : (
        <p className="m-0 text-small text-ink-muted">Tick the classes that follow these timings. A class can follow one set of timings a season; ticking it here moves it off its other timings.</p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Wing" value={level} onChange={(e) => setLevel(e.target.value)} options={[{ value: "", label: "All wings" }, ...levels.map(([value, label]) => ({ value, label }))]} />
        {/* as tall as the box beside it, so the tick sits level with the box, not with its bottom edge */}
        <Checkbox className="min-h-10" label="Check all" disabled={readOnly || shown.length === 0} checked={allShown} indeterminate={someShown && !allShown} onChange={(e) => setPicked((p) => (e.target.checked ? new Set([...p, ...shown]) : new Set([...p].filter((x) => !shown.includes(x)))))} />
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {shown.map((l) => {
          const other = elsewhere(l);
          const locked = schedule.main && !other;
          return (
            <Checkbox
              key={l}
              disabled={readOnly || locked}
              checked={picked.has(l)}
              onChange={() => toggle(l)}
              label={
                <span>
                  {l}
                  {other && !picked.has(l) && <span className="block text-small text-ink-muted">on {other.name}</span>}
                </span>
              }
            />
          );
        })}
      </div>
      {save.isError && (
        <Banner
          tone={save.error instanceof ApiError && save.error.code === "CONCURRENCY" ? "warning" : "danger"}
          title="Classes not moved."
          {...(save.error instanceof ApiError && save.error.code === "CONCURRENCY"
            ? {
                actions: (
                  <Button size="sm" variant="secondary" icon="refresh" onClick={onSaved}>
                    Reload
                  </Button>
                ),
              }
            : {})}
        >
          {inUseText(save.error)}
        </Banner>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" icon="check" disabled={!changed} loading={save.isPending} loadingLabel="Saving…" onClick={() => save.mutate()}>
            Save classes
          </Button>
          {changed && (
            <Button variant="quiet" onClick={() => setPicked(new Set(schedule.sections))}>
              Undo
            </Button>
          )}
          <span className="text-small text-ink-muted">{picked.size} ticked</span>
        </div>
      )}
    </div>
  );
}

const newSchema = z.object({ name: z.string().trim().min(3, { error: "Give the timings a name of at least 3 letters, for example “Evening shift”." }) });

function NewScheduleModal({ season, list, onClose, onDone }: { season: TimetableSeason; list: BellSchedule[]; onClose: () => void; onDone: (id: string | null) => void }) {
  const ctx = useCtx();
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState(list.find((s) => s.season === season && s.main)?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => timetableApi.createSchedule({ campus: ctx.campus as CampusCode, session: ctx.session, season, name: name.trim(), copyFrom: copyFrom || null }),
    onSuccess: (all) => onDone(all.find((s) => s.season === season && s.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null),
    onError: (e) => setError(e instanceof ApiError && e.field === "name" ? e.message : null),
  });
  const submit = () => {
    const v = newSchema.safeParse({ name });
    if (!v.success) {
      setError(v.error.issues[0]?.message ?? "Enter a name.");
      return;
    }
    setError(null);
    create.mutate();
  };
  return (
    <Modal
      open
      onClose={() => !create.isPending && onClose()}
      title={`New ${SEASON_LABEL[season].toLowerCase()}`}
      description="For classes that keep different hours: seniors with more periods, an evening shift, or a later break."
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button variant="primary" icon="plus" loading={create.isPending} loadingLabel="Creating…" onClick={submit}>
            Create timings
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Evening shift" {...(error ? { error } : {})} />
        <Select label="Start from a copy of" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} options={list.map((s) => ({ value: s.id, label: `${s.name} (${SEASON_LABEL[s.season].toLowerCase()})` }))} help="You can change every time after creating it, then tick the classes that follow it." />
        {create.isError && !error && (
          <Banner tone="danger" title="Not created.">
            {errorText(create.error)}
          </Banner>
        )}
      </div>
    </Modal>
  );
}

/** Period timings per campus: assembly, period length, the break, and Friday's short day; several timings for classes with other hours; winter timings ready to switch. */
export function PeriodsPage() {
  const ctx = useCtx();
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCanEdit();
  const q = useQuery({ ...timetableQueries.schedules(ctx), enabled: ctx.campus !== "ALL" });
  const [selected, setSelected] = useState<string | null>(null);
  const [activate, setActivate] = useState<BellSchedule | null>(null);
  const [remove, setRemove] = useState<BellSchedule | null>(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<"times" | "classes">("times");
  const list = q.data ?? [];
  const activeSeason = list.find((s) => s.active)?.season ?? "GENERAL";
  const current = list.find((s) => s.id === selected) ?? list.find((s) => s.active && s.main) ?? list[0];
  const season = current?.season ?? activeSeason;
  const inSeason = list.filter((s) => s.season === season);
  // the season not in use, to switch to (the board shows "Use winter timings" beside the season switch)
  const otherSeason: TimetableSeason = activeSeason === "GENERAL" ? "WINTER" : "GENERAL";
  const otherMain = list.find((s) => s.season === otherSeason && s.main) ?? list.find((s) => s.season === otherSeason);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["timetable"] });
  };
  const use = useMutation({
    mutationFn: (id: string) => timetableApi.activateSchedule(id),
    onSuccess: (all) => {
      const on = all.find((s) => s.active)!;
      setActivate(null);
      refresh();
      toast({ title: `${SEASON_LABEL[on.season]} in use`, message: `From today, timetables, the teachers' Teaching pages and printed slips show ${SEASON_LABEL[on.season].toLowerCase()}.` });
    },
  });
  const del = useMutation({
    mutationFn: (id: string) => timetableApi.deleteSchedule(id),
    onSuccess: () => {
      const name = remove?.name;
      setRemove(null);
      setSelected(null);
      refresh();
      toast({ title: `${name ?? "Timings"} removed`, message: "Its classes follow the main timings now." });
    },
  });

  return (
    <TimetableShell title="Bell timings">
      <RequireSingleCampus action="bell timings">
        {q.isError && <QueryError what="Bell timings" error={q.error} onRetry={() => void q.refetch()} />}
        {!current ? (
          <Skeleton height={420} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented
                aria-label="Season"
                value={season}
                onChange={(v) => setSelected(list.find((s) => s.season === v && s.main)?.id ?? null)}
                options={(["GENERAL", "WINTER"] as TimetableSeason[]).map((s) => ({ value: s, label: `${SEASON_LABEL[s]}${s === activeSeason ? " · in use" : ""}` }))}
              />
              <div className="flex flex-wrap gap-2">
                {canEdit && otherMain && <Button onClick={() => setActivate(otherMain)}>Use {SEASON_LABEL[otherSeason].toLowerCase()}</Button>}
                {canEdit && (
                  <Button icon="plus" onClick={() => setCreating(true)}>
                    New timings
                  </Button>
                )}
                <Link to="/timetable/generate" className={buttonClassName({ variant: canEdit ? "secondary" : "quiet" })}>
                  Generate timings
                </Link>
              </div>
            </div>
            <div className="tt-schedules">
              {inSeason.map((s, i) => {
                const n = bellDay(s, s.normal);
                const f = bellDay(s, s.friday);
                const on = current.id === s.id;
                return (
                  <section key={s.id} className={cx("tt-schedule mtb-rise", on && "is-on")} style={{ "--i": i } as CSSProperties} aria-labelledby={`tt-sched-${s.id}`}>
                    <div className="tt-schedule-head">
                      <h2 id={`tt-sched-${s.id}`}>{s.name}</h2>
                      {/* the board's slate "Main" tag: the design system's quiet slate badge */}
                      {s.main && (
                        <StatusBadge status="holiday" dot={false}>
                          Main
                        </StatusBadge>
                      )}
                      {s.active ? (
                        <StatusBadge status="success" dot={false}>
                          In use
                        </StatusBadge>
                      ) : (
                        <StatusBadge status="neutral">Ready</StatusBadge>
                      )}
                    </div>
                    <p className="is-lead mtb-num">
                      Assembly {clockTime(s.assemblyStart)}
                      {s.firstLectureStart ? ` · period 1 at ${clockTime(s.firstLectureStart)}` : ""} · {s.normal.periods} periods of {s.normal.periodMins} min ·{" "}
                      {ruleBreaks(s.normal).length > 1 ? `${ruleBreaks(s.normal).length} breaks (after ${ruleBreaks(s.normal).map((b) => b.after).join(", ")})` : `break ${s.normal.breakMins} min after period ${s.normal.breakAfter}`} · closes {clockTime(n.offTime)}
                    </p>
                    <p className="mtb-num">
                      Friday: {s.friday.periods} periods of {s.friday.periodMins} min · closes {clockTime(f.offTime)}
                    </p>
                    <p>
                      {s.sections.length} {s.sections.length === 1 ? "class" : "classes"}: {s.sections.slice(0, 6).join(", ")}
                      {s.sections.length > 6 ? ` and ${s.sections.length - 6} more` : ""}
                    </p>
                    <div className="tt-schedule-actions">
                      <Button size="sm" onClick={() => setSelected(s.id)} aria-pressed={on} aria-label={`${canEdit ? "Edit" : "View"} ${s.name}`}>
                        {canEdit ? "Edit" : "View"}
                      </Button>
                      {canEdit && !s.main && (
                        <Button size="sm" variant="danger-quiet" className="tt-btn-flat" onClick={() => setRemove(s)} aria-label={`Remove ${s.name}`}>
                          Remove
                        </Button>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
            <Panel
              id="tt-bell"
              rise={2}
              ruled
              className="tt-ruled"
              title={`${current.name} · ${SEASON_LABEL[current.season]} · ${campusLabel(ctx.campus)}`}
              description="Times are worked out from these few numbers, so every class, teacher and printed slip shows the same bell. Classes with other hours (seniors, an evening shift) get their own timings."
              actions={<Segmented aria-label="Show" value={tab} onChange={(v) => setTab(v as "times" | "classes")} options={[{ value: "times", label: "Times" }, { value: "classes", label: `Classes (${current.sections.length})` }]} />}
            >
              {tab === "times" ? <ScheduleEditor key={`${current.id}:${current.rowVer}`} schedule={current} onSaved={refresh} /> : <SectionPicker key={`${current.id}:${current.rowVer}`} schedule={current} all={list} onSaved={refresh} />}
            </Panel>
          </>
        )}
        {activate && (
          <ConfirmDialog
            open
            onClose={() => setActivate(null)}
            onConfirm={() => use.mutate(activate.id)}
            title={`Switch to ${SEASON_LABEL[activate.season].toLowerCase()}?`}
            message={`Every class moves to its ${SEASON_LABEL[activate.season].toLowerCase()} (assembly at ${clockTime(activate.assemblyStart)} on the main timings). Lessons keep their periods; only the times change.`}
            confirmLabel="Switch timings"
            loading={use.isPending}
            error={use.isError ? inUseText(use.error) : undefined}
          />
        )}
        {remove && (
          <ConfirmDialog
            open
            tone="danger"
            onClose={() => setRemove(null)}
            onConfirm={() => del.mutate(remove.id)}
            title={`Remove ${remove.name}?`}
            message={`Its ${remove.sections.length} ${remove.sections.length === 1 ? "class goes" : "classes go"} back to the main timings.`}
            confirmLabel="Remove timings"
            loading={del.isPending}
            error={del.isError ? inUseText(del.error) : undefined}
          />
        )}
        {creating && (
          <NewScheduleModal
            season={season}
            list={list}
            onClose={() => setCreating(false)}
            onDone={(id) => {
              setCreating(false);
              refresh();
              if (id) {
                setSelected(id);
                setTab("classes");
              }
              toast({ title: "Timings created", message: "Change the times if needed, then tick the classes that follow them." });
            }}
          />
        )}
      </RequireSingleCampus>
    </TimetableShell>
  );
}
