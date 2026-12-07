import { ApiError, bellDay, clockTime, fromMinutes, SEASON_LABEL, timetableApi, timetableQueries, toMinutes, type BellDayRule, type BellScheduleBody, type CampusCode, type TimetableSeason } from "@mtb/api";
import { Banner, Button, buttonClassName, Input, Panel, Segmented, Select, Skeleton, useToast } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Letterhead } from "../../app/print/letterhead";
import { campusLabel } from "../../app/shell/campus";
import { RequireSingleCampus } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { Preview } from "./PeriodsPage";
import { errorText, PrintArea, printSoon, QueryError, TimetableShell, useCanEdit } from "./shared";

/** A break asked for at a clock time: it goes at the period boundary nearest that time. */
interface WantedBreak {
  at: string;
  mins: number;
}

interface DayInput {
  close: string;
  slotMins: number;
  breaks: WantedBreak[];
}

interface DayResult {
  rule: BellDayRule;
  /** Minutes left between the last period and the closing time. */
  spare: number;
  /** Breaks that fell after the last period and were left out. */
  dropped: WantedBreak[];
  problem: string | null;
}

const isTime = (v: string) => /^\d{2}:\d{2}$/.test(v);
const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

/**
 * Divides a day (change request 03-Dec-2026, Module 05: "General Timetable Generator"): from the time period 1 starts,
 * as many whole slots as fit before the closing time; each break goes at the period boundary nearest the time asked
 * (never before period 1 or after the last period). The result is an ordinary day rule, so the server works out the
 * same times (tt.vw_BellPeriod) and every timetable, slip and teacher page shows them.
 */
export function divideDay(firstStart: number, d: DayInput, label: string): DayResult {
  const fail = (problem: string): DayResult => ({ rule: { periodMins: d.slotMins, periods: 0, breakAfter: 1, breakMins: 0, extraBreaks: [] }, spare: 0, dropped: [], problem });
  if (!isTime(d.close)) return fail(`${label}: give the closing time.`);
  if (!(d.slotMins >= 15 && d.slotMins <= 90)) return fail(`${label}: a period can be 15 to 90 minutes long.`);
  if (d.breaks.some((b) => !isTime(b.at) || !(b.mins >= 5 && b.mins <= 60))) return fail(`${label}: give each break a time and 5 to 60 minutes.`);
  if (d.breaks.length > 5) return fail(`${label}: a day can have up to 5 breaks.`);
  const close = toMinutes(d.close);
  const pending = [...d.breaks].sort((a, b) => toMinutes(a.at) - toMinutes(b.at));
  const placed: Array<{ after: number; mins: number }> = [];
  let t = firstStart;
  let n = 0;
  for (;;) {
    const next = pending[0];
    // a break goes now (after period n) when this boundary is nearer its time than the next one
    // (two breaks asked near one boundary: the second waits for the next one)
    if (next && n >= 1 && Math.abs(t - toMinutes(next.at)) <= Math.abs(t + d.slotMins - toMinutes(next.at)) && !placed.some((p) => p.after === n)) {
      placed.push({ after: n, mins: next.mins });
      t += next.mins;
      pending.shift();
      continue;
    }
    if (t + d.slotMins > close) break;
    n++;
    t += d.slotMins;
  }
  // a break after the last period is not a break
  const dropped = [...pending];
  while (placed.length && placed[placed.length - 1]!.after >= n) {
    const last = placed.pop()!;
    t -= last.mins;
    dropped.unshift({ at: fromMinutes(t), mins: last.mins });
  }
  if (n < 2) return fail(`${label}: fewer than 2 periods fit before ${clockTime(d.close)}. Close later or shorten the periods.`);
  if (n > 16) return fail(`${label}: ${n} periods fit, more than 16. Make the periods longer or close earlier.`);
  const [first, ...rest] = placed;
  return {
    rule: { periodMins: d.slotMins, periods: n, breakAfter: first?.after ?? 1, breakMins: first?.mins ?? 0, extraBreaks: rest },
    spare: close - t,
    dropped,
    problem: null,
  };
}

function DayFields({ title, value, onChange, disabled }: { title: string; value: DayInput; onChange: (d: DayInput) => void; disabled: boolean }) {
  const setBreak = (i: number, patch: Partial<WantedBreak>) => onChange({ ...value, breaks: value.breaks.map((b, k) => (k === i ? { ...b, ...patch } : b)) });
  return (
    <div className="tt-form">
      <h3>{title}</h3>
      <Input label="School closes at" type="time" disabled={disabled} value={value.close} onChange={(e) => onChange({ ...value, close: e.target.value })} />
      <Input label="Minutes a period" amount inputMode="numeric" disabled={disabled} value={Number.isNaN(value.slotMins) ? "" : String(value.slotMins)} onChange={(e) => onChange({ ...value, slotMins: num(e.target.value) })} />
      <div className="tt-form-wide grid gap-2">
        <span className="mtb-label">Breaks</span>
        {value.breaks.length === 0 && <span className="text-small text-ink-muted">No break.</span>}
        {value.breaks.map((b, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <Input label="Around" type="time" disabled={disabled} value={b.at} onChange={(e) => setBreak(i, { at: e.target.value })} />
            <Input label="Minutes" amount inputMode="numeric" disabled={disabled} value={Number.isNaN(b.mins) ? "" : String(b.mins)} onChange={(e) => setBreak(i, { mins: num(e.target.value) })} />
            {!disabled && (
              <Button size="sm" variant="quiet" icon="trash" onClick={() => onChange({ ...value, breaks: value.breaks.filter((_, k) => k !== i) })}>
                Remove
              </Button>
            )}
          </div>
        ))}
        {!disabled && value.breaks.length < 5 && (
          <div>
            <Button size="sm" icon="plus" onClick={() => onChange({ ...value, breaks: [...value.breaks, { at: value.breaks.length ? fromMinutes(Math.min(toMinutes(value.breaks[value.breaks.length - 1]!.at) + 120, 23 * 60)) : "10:30", mins: 15 }] })}>
              Add a break
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Timetable › Generate timings (change request 03-Dec-2026, Module 05): opening time, closing time, minutes a period and
 * the break times in; a complete day of periods out, for Monday to Saturday and for Friday. Saved as new timings, or as
 * the times of timings that exist (the timetable as it was is kept under History first, by the server).
 */
export function GeneratePage() {
  const ctx = useCtx();
  const toast = useToast();
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const list = useQuery({ ...timetableQueries.schedules(ctx), enabled: ctx.campus !== "ALL" });
  const [open, setOpen] = useState("07:45");
  const [assembly, setAssembly] = useState(15);
  const [normal, setNormal] = useState<DayInput>({ close: "13:30", slotMins: 40, breaks: [{ at: "10:30", mins: 30 }] });
  const [friday, setFriday] = useState<DayInput>({ close: "12:15", slotMins: 35, breaks: [{ at: "10:15", mins: 15 }] });
  const [mode, setMode] = useState<"new" | "replace">("new");
  const [name, setName] = useState("");
  const [season, setSeason] = useState<TimetableSeason>("GENERAL");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);

  const startOk = isTime(open) && assembly >= 0 && assembly <= 45;
  const first = startOk ? toMinutes(open) + assembly : 0;
  const n = divideDay(first, normal, "Monday to Saturday");
  const f = divideDay(first, friday, "Friday");
  const morning = startOk && toMinutes(open) < 12 * 60;
  const fridayLate = !f.problem && morning && toMinutes(bellDay({ assemblyStart: open, assemblyMins: assembly }, f.rule).offTime) > toMinutes("12:30");
  const problem = !startOk ? "Give the opening time, and assembly of up to 45 minutes." : (n.problem ?? f.problem ?? (fridayLate ? "On Friday school must close by 12:30 PM for Jumu'ah. Close earlier on Friday or shorten the periods." : null));
  const body: Omit<BellScheduleBody, "rowVer" | "name"> = { assemblyStart: open, assemblyMins: assembly, firstLectureStart: null, normal: n.rule, friday: f.rule };
  const days = problem ? null : { normal: bellDay(body, n.rule), friday: bellDay(body, f.rule) };
  const schedules = list.data ?? [];
  const chosen = schedules.find((s) => s.id === target) ?? schedules.find((s) => s.active && s.main);

  const save = useMutation({
    mutationFn: async () => {
      if (mode === "replace") {
        if (!chosen) throw new Error("Choose the timings to change.");
        return timetableApi.saveSchedule(chosen.id, { ...body, name: chosen.name, rowVer: chosen.rowVer });
      }
      const all = await timetableApi.createSchedule({ campus: ctx.campus as CampusCode, session: ctx.session, season, name: name.trim(), copyFrom: null });
      const made = all.find((s) => s.season === season && s.name.toLowerCase() === name.trim().toLowerCase());
      if (!made) throw new Error("The new timings were not found. Reload Bell timings.");
      return timetableApi.saveSchedule(made.id, { ...body, name: made.name, rowVer: made.rowVer });
    },
    onSuccess: (s) => {
      void qc.invalidateQueries({ queryKey: ["timetable"] });
      setError(null);
      toast({
        title: mode === "new" ? `${s.name} created` : `${s.name} changed`,
        message: mode === "new" ? "Tick the classes that follow these timings under Bell timings › Classes." : "The timetable as it was is kept under History.",
      });
    },
    onError: (e) => setError(e instanceof ApiError ? errorText(e) : e instanceof Error ? e.message : errorText(e)),
  });
  const canSave = canEdit && !problem && (mode === "replace" ? !!chosen : name.trim().length >= 3);

  return (
    <TimetableShell
      title="Generate timings"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button icon="printer" disabled={!!problem} onClick={printSoon}>
            Print
          </Button>
          <Link to="/timetable/periods" className={buttonClassName({ variant: "quiet" })}>
            Bell timings
          </Link>
        </div>
      }
    >
      <RequireSingleCampus action="timings">
        {list.isError && <QueryError what="Bell timings" error={list.error} onRetry={() => void list.refetch()} />}
        <Panel id="tt-gen" rise={0} title="The school day" description="Give the opening and closing times, the minutes a period and when the breaks are. The day is divided into whole periods; each break goes at the period change nearest its time.">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="grid gap-4">
              <div className="tt-form">
                <h3>Opening</h3>
                <Input label="School opens (assembly)" type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
                <Input label="Assembly minutes" amount inputMode="numeric" value={Number.isNaN(assembly) ? "" : String(assembly)} onChange={(e) => setAssembly(num(e.target.value))} help="0 when period 1 starts at opening time." />
              </div>
              <DayFields title="Monday to Thursday and Saturday" value={normal} onChange={setNormal} disabled={false} />
              <DayFields title="Friday" value={friday} onChange={setFriday} disabled={false} />
              {problem ? (
                <Banner tone="warning" title="These times don't divide into a day yet.">
                  {problem}
                </Banner>
              ) : (
                <Banner tone="success" icon="checkCircle" title={`${n.rule.periods} periods of ${n.rule.periodMins} minutes (Friday ${f.rule.periods} of ${f.rule.periodMins})`}>
                  {n.spare > 0 ? `${n.spare} ${n.spare === 1 ? "minute is" : "minutes are"} left before the closing time on Monday to Saturday. ` : "The day ends exactly at the closing time. "}
                  {f.spare > 0 ? `Friday: ${f.spare} spare ${f.spare === 1 ? "minute" : "minutes"}. ` : ""}
                  {[...n.dropped, ...f.dropped].length > 0 ? `${[...n.dropped, ...f.dropped].length} break(s) fell after the last period and were left out.` : ""}
                </Banner>
              )}
            </div>
            <div className="grid content-start gap-2">
              <span className="text-small font-medium text-ink">The generated day</span>
              {days ? <Preview normal={days.normal} friday={days.friday} /> : <Skeleton height={240} />}
            </div>
          </div>
        </Panel>

        {canEdit && (
          <Panel id="tt-gen-save" rise={1} title="Use these times" description="As new timings that classes can be put on, or as the times of timings you have. Changing timings keeps the timetable as it was under History first.">
            <div className="grid gap-4">
              <Segmented aria-label="Save as" value={mode} onChange={(v) => setMode(v as "new" | "replace")} options={[{ value: "new", label: "New timings" }, { value: "replace", label: "Change timings I have" }]} />
              {mode === "new" ? (
                <div className="tt-form">
                  <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Senior classes, 12 periods" />
                  <Select label="Season" value={season} onChange={(e) => setSeason(e.target.value as TimetableSeason)} options={(["GENERAL", "WINTER"] as TimetableSeason[]).map((s) => ({ value: s, label: SEASON_LABEL[s] }))} />
                </div>
              ) : list.data ? (
                <Select
                  label="Timings to change"
                  value={chosen?.id ?? ""}
                  onChange={(e) => setTarget(e.target.value)}
                  options={schedules.map((s) => ({ value: s.id, label: `${s.name} (${SEASON_LABEL[s.season].toLowerCase()}${s.main ? ", main" : ""}) · ${s.sections.length} classes` }))}
                  help={chosen ? `${chosen.sections.length} classes follow these timings. A class with lessons in periods the new day does not have is refused: move those lessons first.` : undefined}
                />
              ) : (
                <Skeleton height={60} />
              )}
              {error && (
                <Banner tone="danger" title="Not saved.">
                  {error}
                </Banner>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" icon="check" disabled={!canSave} loading={save.isPending} loadingLabel="Saving…" onClick={() => save.mutate()}>
                  {mode === "new" ? "Create timings" : `Change ${chosen?.name ?? "timings"}`}
                </Button>
                {save.isSuccess && (
                  <Link to="/timetable/periods" className={buttonClassName({ variant: "quiet" })}>
                    Open Bell timings
                  </Link>
                )}
              </div>
            </div>
          </Panel>
        )}

        {days && (
          <PrintArea>
            <div className="tt-print-page">
              <Letterhead campus={ctx.campus} campusName={campusLabel(ctx.campus)} title="School timings" sub={`Opens ${clockTime(open)} · closes ${clockTime(days.normal.offTime)} (Friday ${clockTime(days.friday.offTime)})`} />
              <Preview normal={days.normal} friday={days.friday} />
            </div>
          </PrintArea>
        )}
      </RequireSingleCampus>
    </TimetableShell>
  );
}
