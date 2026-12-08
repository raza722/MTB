import { clockTime, CLASH_LABEL, dayPlanOf, placedBySubject, reqKey, scheduleOf, sectionPeriodsOn, streamShort, TIMETABLE_DAYS, timetableApi, timetableQueries, type CampusCode, type TimetableBoard, type TimetableClash, type TimetableDay, type TimetableSection, type TimetableSlot } from "@mtb/api";
import { formatDateTime } from "@mtb/domain";
import { Banner, Button, ConfirmDialog, EmptyState, Icon, Modal, Panel, Segmented, Select, Skeleton, StatusBadge, useToast } from "@mtb/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { RequireSingleCampus } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { classLabel, classOf, ClassWeek, SectionChecks, SectionPicker, SectionSummary, SubjectsTable } from "./ClassWeek";
import {
  collapseDays,
  dayLong,
  errorText,
  PrintArea,
  PrintMatrix,
  PrintTimetable,
  QueryError,
  teacherShort,
  TimetableShell,
  useBoard,
  useBoardIndex,
  useCanEdit,
  usePrintJob,
  useTodayDay,
  type BoardIndex,
  type PrintMatrixRow,
} from "./shared";
import { SlotEditor, type SlotTarget } from "./SlotEditor";

export interface ClassTimetableSearch {
  cls?: string;
  view?: "class" | "day" | "week";
  day?: number;
  /** Class for the whole-week master sheet: "9", "Prep". */
  klass?: string;
}

function sectionStatus(idx: BoardIndex, s: TimetableSection) {
  const own = idx.ofSection(s.classSection);
  const placed = placedBySubject({ slots: own }, s.classSection);
  const need = s.requirements.reduce((a, r) => a + r.periodsPerWeek, 0);
  const have = s.requirements.reduce((a, r) => a + Math.min(placed.get(reqKey(r.subjectId, r.stream)) ?? 0, r.periodsPerWeek), 0);
  const ids = new Set(own.map((x) => x.id));
  const clashes = idx.clashes.filter((c) => c.severity === "BLOCK" && c.slotIds.some((id) => ids.has(id))).length;
  return { need, have, short: need - have, clashes };
}

function ClashList({ idx, onOpen }: { idx: BoardIndex; onOpen: (c: TimetableClash) => void }) {
  const block = idx.clashes.filter((c) => c.severity === "BLOCK");
  const warn = idx.clashes.filter((c) => c.severity === "WARN" && c.kind !== "NO_TEACHER");
  if (block.length === 0 && warn.length === 0) {
    // board: a green tick in a tinted circle, the heading and one line, centred
    return (
      <div className="tt-allclear">
        <span className="tt-allclear-icon" aria-hidden="true">
          <Icon name="check" size={22} />
        </span>
        <b>No clashes</b>
        <p className="text-small text-ink-muted">No teacher or room is booked twice, and nobody is over their maximum.</p>
      </div>
    );
  }
  const groups = [...new Set(warn.map((c) => c.kind))];
  return (
    <ul className="tt-list max-h-[360px] overflow-y-auto pr-1">
      {block.map((c, i) => (
        <li key={`b${i}`} className="mtb-slide-in" style={{ "--i": i } as CSSProperties}>
          <Icon name="alertCircle" className="text-danger-ink" />
          <button type="button" className="tt-link grid min-w-0" onClick={() => onOpen(c)}>
            <b className="text-ink">{CLASH_LABEL[c.kind]}</b>
            <span className="text-small text-ink-muted">{c.message}</span>
          </button>
          <StatusBadge status="danger" className="ml-auto">
            Fix
          </StatusBadge>
        </li>
      ))}
      {groups.map((k, i) => {
        const list = warn.filter((c) => c.kind === k);
        return (
          <li key={k} className="mtb-slide-in" style={{ "--i": block.length + i } as CSSProperties}>
            <Icon name="alert" className="text-warning-ink" />
            <span className="grid min-w-0">
              <b className="text-ink">
                {CLASH_LABEL[k]} ({list.length})
              </b>
              <span className="text-small text-ink-muted">
                {list
                  .slice(0, 3)
                  .map((c) => c.message)
                  .join(" ")}
                {list.length > 3 ? ` …and ${list.length - 3} more.` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** "Bio: Biology – Rukhsana Bibi" lines for one class period. */
const lessonLines = (idx: BoardIndex, list: TimetableSlot[], withTeacher = true) =>
  list.map((s) => `${s.stream ? `${streamShort(s.stream)}: ` : ""}${idx.subject(s.subjectId).short}${withTeacher ? ` – ${teacherShort(idx.teacher(s.teacherId)?.name ?? "—")}` : ""}`);

function DaySheet({ board, idx, day, sections, onPick, canEdit }: { board: TimetableBoard; idx: BoardIndex; day: TimetableDay; sections: TimetableSection[]; onPick: (t: SlotTarget) => void; canEdit: boolean }) {
  const max = Math.max(1, ...sections.map((s) => sectionPeriodsOn(board, s.classSection, day)));
  const plan = board.days?.[board.schedule.id] ? (day === 5 ? board.days[board.schedule.id]!.friday : board.days[board.schedule.id]!.normal) : day === 5 ? board.friday : board.normal;
  return (
    <div className="tt-matrix-wrap">
      <table className="tt-matrix">
        <caption className="mtb-sr-only">Every class on {dayLong(day)}</caption>
        <thead>
          <tr>
            <th className="tt-sticky" scope="col">
              Class
            </th>
            {Array.from({ length: max }, (_, k) => k + 1).map((p) => (
              <th key={p} scope="col">
                {p}
                <br />
                {plan.periods.find((x) => x.no === p)?.start ?? ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sections.map((s, i) => {
            const own = scheduleOf(board, s.classSection);
            const n = sectionPeriodsOn(board, s.classSection, day);
            const ownPlan = dayPlanOf(board, s.classSection, day);
            return (
              <tr key={s.classSection} style={{ "--i": i } as CSSProperties}>
                <th scope="row" className="tt-sticky">
                  {s.classSection}
                  {!own.main && <span className="block text-small font-normal text-ink-muted">{own.name}</span>}
                </th>
                {Array.from({ length: max }, (_, k) => k + 1).map((p) => {
                  if (p > n) return <td key={p} className="none" />;
                  const list = idx.cell(s.classSection, day, p);
                  const clash = list.some((x) => idx.clashOf(x.id).some((c) => c.severity === "BLOCK"));
                  const at = !own.main ? ownPlan.periods.find((x) => x.no === p)?.start : undefined;
                  const body = list.length ? (
                    <>
                      {list.map((x) => (
                        <span key={x.id} className="block">
                          <b>{x.stream ? `${streamShort(x.stream)}: ` : ""}{idx.subject(x.subjectId).short}</b>
                          <span className="block text-small text-ink-muted">{teacherShort(idx.teacher(x.teacherId)?.name ?? "—")}</span>
                        </span>
                      ))}
                      {at && <span className="block text-small text-ink-subtle">{at}</span>}
                    </>
                  ) : (
                    <span className="text-ink-subtle">Free</span>
                  );
                  return (
                    <td key={p} className={clash ? "over" : undefined}>
                      {canEdit ? (
                        <button type="button" className="tt-link border-0 bg-transparent p-0 text-center" style={{ font: "inherit", cursor: "pointer" }} onClick={() => onPick({ section: s, day, period: p, stream: list.length && list.every((x) => x.stream) ? (list[0]!.stream ?? null) : null })}>
                          {body}
                        </button>
                      ) : (
                        body
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Master-sheet cells for one section across the week: "Teacher: Subject: Mon–Sat" per period. */
function weekCells(idx: BoardIndex, cs: string, periods: number): string[] {
  return Array.from({ length: periods }, (_, k) => {
    const p = k + 1;
    const groups = new Map<string, TimetableDay[]>();
    for (const s of idx.sectionPeriod(cs, p)) {
      const key = `${teacherShort(idx.teacher(s.teacherId)?.name ?? "No teacher")}: ${s.stream ? `${streamShort(s.stream)} ` : ""}${idx.subject(s.subjectId).short}`;
      groups.set(key, [...(groups.get(key) ?? []), s.day]);
    }
    return [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([k, days]) => `${k}: ${collapseDays(days)}`)
      .join("\n");
  });
}

function WeekSheet({ idx, sections, periods }: { idx: BoardIndex; sections: TimetableSection[]; periods: number }) {
  return (
    <div className="tt-matrix-wrap">
      <table className="tt-matrix">
        <caption className="mtb-sr-only">Each section's week, period by period</caption>
        <thead>
          <tr>
            <th className="tt-sticky" scope="col">
              Section
            </th>
            {/* the cells are lines of text, left-aligned: their period heading sits over the start of the text */}
            {Array.from({ length: periods }, (_, k) => (
              <th key={k} scope="col" className="tt-l">
                {k + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sections.map((s, i) => {
            const cells = weekCells(idx, s.classSection, periods);
            return (
              <tr key={s.classSection} style={{ "--i": i } as CSSProperties}>
                <th scope="row" className="tt-sticky">
                  {s.classSection}
                  <span className="block text-small font-normal text-ink-muted">{teacherShort(idx.teacher(s.classTeacherId)?.name ?? "No class teacher")}</span>
                </th>
                {cells.map((c, k) => (
                  <td key={k} className={c ? "tt-wrap" : "none tt-l"}>
                    {c ? c.split("\n").map((line, j) => <span key={j}>{line}</span>) : "·"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Build each class's week period by period, with clashes shown as you choose; print one class or all of them. */
export function ClassTimetablePage({ search, setSearch }: { search: ClassTimetableSearch; setSearch: (s: ClassTimetableSearch) => void }) {
  const ctx = useCtx();
  const q = useBoard();
  const board = q.data;
  const idx = useBoardIndex(board);
  const canEdit = useCanEdit() && !!board && !board.readOnly;
  const [target, setTarget] = useState<SlotTarget | null>(null);
  // set only while printing: one class or all of them; the print pages mount then and go after printing
  const printJob = usePrintJob<boolean>(false);
  const printAll = printJob.what === true;
  // change request 03-Dec-2026 (Module 05): delete a lesson straight from the week, clear a class's day or week
  const [deleting, setDeleting] = useState<SlotTarget | null>(null);
  const [clearing, setClearing] = useState(false);
  const [clearDay, setClearDay] = useState("");
  const toast = useToast();
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: (t: SlotTarget) =>
      timetableApi.saveSlot({ campus: ctx.campus as CampusCode, session: ctx.session, classSection: t.section.classSection, stream: t.stream ?? null, day: t.day, period: t.period, subjectId: null, teacherId: null, room: "" }),
    onSuccess: (_r, t) => {
      void qc.invalidateQueries({ queryKey: timetableQueries.board(ctx).queryKey });
      setDeleting(null);
      toast({ title: `${t.section.classSection} · ${dayLong(t.day)} period ${t.period} deleted`, message: "The period is free now. The timetable before today's changes is kept under History." });
    },
  });
  const clear = useMutation({
    mutationFn: (cs: string) => timetableApi.clearSection(ctx, cs, clearDay ? (Number(clearDay) as TimetableDay) : undefined),
    onSuccess: (r, cs) => {
      void qc.invalidateQueries({ queryKey: timetableQueries.board(ctx).queryKey });
      setClearing(false);
      toast({ title: `${cs}: ${r.cleared} ${r.cleared === 1 ? "period" : "periods"} cleared`, message: `${clearDay ? dayLong(Number(clearDay) as TimetableDay) : "The whole week"} is free now. The timetable before today's changes is kept under History.` });
    },
  });
  const view = search.view ?? "class";
  const todayDay = useTodayDay();
  const day = (search.day && search.day >= 1 && search.day <= 6 ? search.day : (todayDay ?? 1)) as TimetableDay;
  const section = board?.sections.find((s) => s.classSection === search.cls) ?? board?.sections[0];
  const st = idx && section ? sectionStatus(idx, section) : null;
  const blockCount = idx?.clashes.filter((c) => c.severity === "BLOCK").length ?? 0;
  const classes = board ? [...new Set(board.sections.map((s) => classOf(s.classSection)))] : [];
  const klass = search.klass && classes.includes(search.klass) ? search.klass : (classes.find((c) => c === "9") ?? classes[0] ?? "");
  const classSections = board ? board.sections.filter((s) => classOf(s.classSection) === klass) : [];
  const weekPeriods = board ? Math.max(1, ...classSections.map((s) => { const sc = scheduleOf(board, s.classSection); return Math.max(sc.normal.periods, sc.friday.periods); })) : 0;

  const openClash = (c: TimetableClash) => {
    const slot = board?.slots.find((s) => s.id === c.slotIds[0]);
    if (!slot || !board) return;
    setSearch({ ...search, view: "class", cls: slot.classSection });
    const sec = board.sections.find((s) => s.classSection === slot.classSection);
    if (sec && canEdit) setTarget({ section: sec, day: slot.day, period: slot.period, stream: slot.stream ?? null });
  };

  const print = (all: boolean) => printJob.print(all);

  const classGrid = (s: TimetableSection) => ({
    schedule: scheduleOf(board!, s.classSection),
    streams: s.streams,
    split: (d: TimetableDay, p: number) => idx!.split(s.classSection, d, p),
  });

  return (
    <TimetableShell
      title="Class timetables"
      meta={board ? <span className="text-small text-ink-muted">Last changed by {board.updatedBy}, {formatDateTime(board.updatedAt)}</span> : undefined}
      actions={
        board && (
          <div className="flex flex-wrap items-center gap-2">
            <Button icon="printer" onClick={() => print(false)}>
              Print
            </Button>
            <Button onClick={() => print(true)}>Print all classes</Button>
            {canEdit && view === "class" && section && (
              <>
                {/* the destructive action last, set apart from printing */}
                <span className="tt-actions-sep" aria-hidden="true" />
                <Button
                  icon="trash"
                  variant="danger-quiet"
                  className="tt-btn-flat"
                  onClick={() => {
                    clear.reset();
                    setClearDay("");
                    setClearing(true);
                  }}
                >
                  Clear lessons…
                </Button>
              </>
            )}
          </div>
        )
      }
    >
      <RequireSingleCampus action="class timetables">
        {/* the view switch on its own row under the sub-navigation, so the header's buttons stay on one line */}
        {board && (
          <Segmented
            className="justify-self-start"
            aria-label="View"
            value={view}
            onChange={(v) => setSearch({ ...search, view: v as "class" | "day" | "week" })}
            options={[
              { value: "class", label: "One class" },
              { value: "day", label: "All classes, one day" },
              { value: "week", label: "One class, whole week" },
            ]}
          />
        )}
        {q.isError && <QueryError what="The timetable" error={q.error} onRetry={() => void q.refetch()} />}
        {!board || !idx ? (
          <div className="tt-split">
            <Skeleton height={520} />
            <Skeleton height={520} />
          </div>
        ) : (
          <>
            {blockCount > 0 && (
              <Banner tone="danger" title={`${blockCount} ${blockCount === 1 ? "clash needs" : "clashes need"} fixing before the timetable is printed.`}>
                They came across from the old timetable, which only warned and let the clash be saved. Open one below to fix it.
              </Banner>
            )}
            {view === "day" ? (
              <Panel
                id="tt-day"
                rise={0}
                flush
                title={`Every class on ${dayLong(day)}`}
                description={`${campusLabel(ctx.campus)} · the old "class-wise master sheet", live. Times are the school day's; classes on other timings show their own.`}
                actions={<Select aria-label="Day" value={String(day)} onChange={(e) => setSearch({ ...search, day: Number(e.target.value) })} options={TIMETABLE_DAYS.map((d) => ({ value: String(d.day), label: d.long }))} />}
              >
                <DaySheet board={board} idx={idx} day={day} sections={board.sections} canEdit={canEdit} onPick={setTarget} />
              </Panel>
            ) : view === "week" ? (
              <Panel
                id="tt-week"
                rise={0}
                flush
                title={`${classLabel(klass)}: every section's week`}
                description={`${classSections.length} ${classSections.length === 1 ? "section" : "sections"}. Each cell: teacher, subject and the days of that period. Print gives the section-wise master sheet.`}
                actions={<Select aria-label="Class" value={klass} onChange={(e) => setSearch({ ...search, klass: e.target.value })} options={classes.map((c) => ({ value: c, label: classLabel(c) }))} />}
              >
                {classSections.length === 0 ? <EmptyState icon="layers" title="No sections" description="This class has no sections at this campus." /> : <WeekSheet idx={idx} sections={classSections} periods={weekPeriods} />}
              </Panel>
            ) : (
              <div className="tt-class-wrap">
               <div className="tt-class-layout">
                <SectionPicker board={board} current={section?.classSection ?? ""} statusOf={(s) => sectionStatus(idx, s)} onPick={(cs) => setSearch({ ...search, cls: cs })} />
                {section && st && (
                  <div className="grid min-w-0 gap-4">
                    <SectionSummary board={board} idx={idx} section={section} st={st} />
                    <ClassWeek
                      key={section.classSection}
                      board={board}
                      idx={idx}
                      section={section}
                      canEdit={canEdit}
                      onEdit={setTarget}
                      onDelete={(t) => {
                        del.reset();
                        setDeleting(t);
                      }}
                    />
                    <div className="tt-side-row">
                      <SubjectsTable idx={idx} section={section} />
                      <SectionChecks idx={idx} section={section} onOpen={openClash} />
                    </div>
                  </div>
                )}
               </div>
              </div>
            )}

            <Panel id="tt-clashes" rise={2} title="Clashes and warnings, whole campus" description="Checked across the whole campus every time a period is saved, by clock time across bell timings. Red ones must be fixed or kept with a reason.">
              <ClashList idx={idx} onOpen={openClash} />
            </Panel>

            {printJob.printing && (
              <PrintArea>
                {view === "day"
                  ? (() => {
                      const max = Math.max(1, ...board.sections.map((s) => sectionPeriodsOn(board, s.classSection, day)));
                      const plan = day === 5 ? board.friday : board.normal;
                      const rows: PrintMatrixRow[] = board.sections.map((s) => {
                        const own = scheduleOf(board, s.classSection);
                        const ownPlan = dayPlanOf(board, s.classSection, day);
                        return {
                          key: s.classSection,
                          label: s.classSection,
                          ...(own.main ? {} : { sub: own.name }),
                          cells: Array.from({ length: max }, (_, k) => {
                            const list = idx.cell(s.classSection, day, k + 1);
                            const at = !own.main && list.length ? ownPlan.periods.find((x) => x.no === k + 1)?.start : undefined;
                            return [...lessonLines(idx, list), ...(at ? [clockTime(at).slice(0, 5)] : [])].join("\n");
                          }),
                        };
                      });
                      return (
                        <PrintMatrix
                          board={board}
                          title="One Day Time Table"
                          scope={`Day: ${dayLong(day)}`}
                          right={`Total Sections: ${board.sections.length}`}
                          rowHeader="Class"
                          timingRow
                          columns={Array.from({ length: max }, (_, k) => {
                            const t = plan.periods.find((x) => x.no === k + 1);
                            return { no: k + 1, ...(t ? { time: `${clockTime(t.start).slice(0, 5)}–${clockTime(t.end).slice(0, 5)}` } : {}) };
                          })}
                          rows={rows}
                          note={board.schedules.length > 1 ? `Times in the heading are the ${board.schedule.name.toLowerCase()}; classes on other timings show their own start time.` : undefined}
                        />
                      );
                    })()
                  : view === "week"
                    ? (printAll ? classes : [klass]).map((k) => {
                        const list = board.sections.filter((s) => classOf(s.classSection) === k);
                        const max = Math.max(1, ...list.map((s) => { const sc = scheduleOf(board, s.classSection); return Math.max(sc.normal.periods, sc.friday.periods); }));
                        return (
                          <PrintMatrix
                            key={k}
                            board={board}
                            title={`Section Wise Master Sheet for Class : ${classLabel(k)}`}
                            scope=""
                            right={`Total Sections: ${list.length}`}
                            rowHeader="Section"
                            columns={Array.from({ length: max }, (_, i) => ({ no: i + 1 }))}
                            rows={list.map((s) => ({ key: s.classSection, label: s.classSection, sub: idx.teacher(s.classTeacherId)?.name ?? "", cells: weekCells(idx, s.classSection, max) }))}
                          />
                        );
                      })
                    : (printAll ? board.sections : section ? [section] : []).map((s) => (
                        <PrintTimetable
                          key={s.classSection}
                          board={board}
                          title={`Class timetable · ${s.classSection}`}
                          scope={`Class teacher ${idx.teacher(s.classTeacherId)?.name ?? "—"} · ${s.room || "—"}`}
                          {...classGrid(s)}
                          cell={(d, p, stream) => {
                            const list = idx.cell(s.classSection, d, p);
                            const slot = stream ? list.find((x) => x.stream === stream) : list.find((x) => !x.stream);
                            return slot ? { title: idx.subject(slot.subjectId).short, line: teacherShort(idx.teacher(slot.teacherId)?.name ?? "—") } : null;
                          }}
                        />
                      ))}
              </PrintArea>
            )}

            {target && <SlotEditor key={`${target.section.classSection}-${target.day}-${target.period}-${target.stream ?? ""}`} board={board} target={target} onClose={() => setTarget(null)} />}
            {deleting && (
              <ConfirmDialog
                open
                tone="danger"
                onClose={() => setDeleting(null)}
                onConfirm={() => del.mutate(deleting)}
                title={`Delete ${deleting.section.classSection}'s lesson on ${dayLong(deleting.day)}, period ${deleting.period}?`}
                message={`${(() => {
                  const s = idx.cell(deleting.section.classSection, deleting.day, deleting.period).find((x) => (x.stream ?? null) === (deleting.stream ?? null));
                  return s ? `${idx.subject(s.subjectId).name} with ${idx.teacher(s.teacherId)?.name ?? "no teacher"}` : "The lesson";
                })()} comes off the timetable; the period is free. Cover arranged for it from today goes too.`}
                confirmLabel="Delete lesson"
                loading={del.isPending}
                error={del.isError ? errorText(del.error) : undefined}
              />
            )}
            {clearing && section && (
              <Modal
                open
                onClose={() => !clear.isPending && setClearing(false)}
                title={`Clear ${section.classSection}'s lessons`}
                description="Every group's lessons come off the timetable. The timetable before today's changes is kept under History, so it can be restored."
                footer={
                  <>
                    <Button variant="quiet" onClick={() => setClearing(false)} disabled={clear.isPending}>
                      Cancel
                    </Button>
                    <Button variant="danger" icon="trash" loading={clear.isPending} loadingLabel="Clearing…" onClick={() => clear.mutate(section.classSection)}>
                      {clearDay ? `Clear ${dayLong(Number(clearDay) as TimetableDay)}` : "Clear the whole week"}
                    </Button>
                  </>
                }
              >
                <div className="grid gap-3">
                  <Select
                    label="Day"
                    value={clearDay}
                    onChange={(e) => setClearDay(e.target.value)}
                    options={[{ value: "", label: "The whole week" }, ...TIMETABLE_DAYS.map((d) => ({ value: String(d.day), label: d.long }))]}
                    help={`${idx.ofSection(section.classSection).filter((x) => !clearDay || x.day === Number(clearDay)).length} periods with a lesson.`}
                  />
                  {clear.isError && (
                    <Banner tone="danger" title="Not cleared.">
                      {errorText(clear.error)}
                    </Banner>
                  )}
                </div>
              </Modal>
            )}
          </>
        )}
      </RequireSingleCampus>
    </TimetableShell>
  );
}
