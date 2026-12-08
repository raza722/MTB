import { examsApi, examsQueries, type CampusCode, type ExamsCalendar, type ExamsCycle, type ExamsCycleInput } from "@mtb/api";
import { formatDate, formatSession, formatWeekday, type IsoDate } from "@mtb/domain";
import { Banner, Button, buttonClassName, ConfirmDialog, DataTable, DatePicker, EmptyState, Icon, Input, Panel, Segmented, Select, SidePanel, Skeleton, StatCard, StatusBadge, Textarea, useToast, type Column } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { campusLabel } from "../../app/shell/campus";
import { PageHeader, useContextLine } from "../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { DocHead, printedOn } from "./print/docs";
import { PrintSheet } from "./print/PrintSheet";
import { errorText, ExamsNav, ExamsScreen, examsToday, LoadError, PrintBar } from "./shared";

/** What a cycle is, in the words of the change request: term exams are "Exams", regular evaluations are "Tests". */
const KIND_LABEL: Record<ExamsCycle["kind"], string> = { TERM: "Exam", TEST: "Test", BOARD: "Board exam" };
/** Status colours as on the Exam calendar board: under way green, coming up blue, over grey. */
const STATUS: Record<ExamsCycle["status"], { label: string; tone: "info" | "success" | "neutral" }> = {
  UPCOMING: { label: "Coming up", tone: "info" },
  ON: { label: "Under way", tone: "success" },
  DONE: { label: "Over", tone: "neutral" },
};

/** "Mon 14-Dec-2026 to Sat 19-Dec-2026", or one day. */
export function cycleDays(c: Pick<ExamsCycle, "from" | "to">) {
  const day = (d: IsoDate) => `${formatWeekday(d).slice(0, 3)} ${formatDate(d)}`;
  return c.from === c.to ? day(c.from) : `${day(c.from)} to ${day(c.to)}`;
}

/** The table's short form, as on the board: "16-Nov to 18-Nov-2026" (the year once when both days share it), or one day. */
function cycleSpan(c: Pick<ExamsCycle, "from" | "to">) {
  if (c.from === c.to) return formatDate(c.from);
  return `${c.from.slice(0, 4) === c.to.slice(0, 4) ? formatDate(c.from).slice(0, 6) : formatDate(c.from)} to ${formatDate(c.to)}`;
}

const wingText = (c: Pick<ExamsCycle, "levelName">) => (c.levelName ? `${c.levelName} wing` : "Every wing");

/** The type's name after the cycle's own, unless the name already says it ("Fortnightly Test 3"). */
const typeNote = (c: Pick<ExamsCycle, "name" | "typeName">) => (c.name.toLowerCase().includes(c.typeName.toLowerCase()) ? "" : c.typeName);

const dayCount = (c: Pick<ExamsCycle, "from" | "to">) => Math.round((Date.parse(c.to) - Date.parse(c.from)) / 86_400_000) + 1;

/**
 * Exams › Calendar (change request 03-Dec-2026, Module 06): the assessment cycles of the session with their first and
 * last day, each named for what it is (Weekly, Fortnightly or Monthly Test, Mid Term, Final Term …), for every wing or
 * one wing. Each line shows how many class-sections have their exam set up and how many are declared, and opens those
 * exams. The cycles also show on the school calendar and the dashboard.
 */
export function CalendarPage() {
  const ctx = useCtx();
  const readOnlyCtx = useReadOnly();
  const canManage = useCan("exams.manage");
  const cal = useQuery(examsQueries.calendar(ctx));
  const [kind, setKind] = useState<"ALL" | "EXAMS" | "TESTS">("ALL");
  const [wing, setWing] = useState("");
  const [editing, setEditing] = useState<ExamsCycle | "new" | null>(null);
  const [removing, setRemoving] = useState<ExamsCycle | null>(null);
  const [printing, setPrinting] = useState(false);
  const toast = useToast();
  const queryClient = useQueryClient();
  const data = cal.data;
  const editable = Boolean(data && !data.readOnly && canManage && !readOnlyCtx);

  const remove = useMutation({
    mutationFn: (c: ExamsCycle) => examsApi.deleteCycle(ctx, c.id),
    onSuccess: (next, c) => {
      queryClient.setQueryData(examsQueries.calendar(ctx).queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
      toast({ title: `${c.name} removed from the calendar`, message: "Its exams stay as they are." });
      setRemoving(null);
    },
  });

  const all = data?.cycles ?? [];
  const inWing = all.filter((c) => !wing || c.levelId === null || c.levelId === wing);
  const rows = inWing.filter((c) => kind === "ALL" || (kind === "TESTS" ? c.kind === "TEST" : c.kind !== "TEST"));
  const upcoming = all.filter((c) => c.status === "UPCOMING");
  const next = upcoming[0];
  const now = all.filter((c) => c.status === "ON");
  const exams = all.filter((c) => c.kind !== "TEST").length;
  const tests = all.length - exams;
  const wingExams = inWing.filter((c) => c.kind !== "TEST").length;
  // "All campuses" heads the printout with the school name alone, not Khalid Campus (audit, 07-Dec-2026)
  const campus: CampusCode | "ALL" = ctx.campus;
  const word = (c: Pick<ExamsCycle, "kind">, n: number) => (c.kind === "TEST" ? (n === 1 ? "test" : "tests") : n === 1 ? "exam" : "exams");

  // Columns as on the Exam calendar board (07-Dec-2026): the days in short with their length and campus; the name with
  // its kind and, under it, its type, wing and note on one line; set up and declared with a bar of the declared share;
  // the status; the exams, Change and Remove as three text buttons.
  const columns: Array<Column<ExamsCycle>> = [
    {
      key: "days",
      header: "Days",
      width: 210,
      render: (c) => (
        <span className="grid">
          <span className="mtb-num whitespace-nowrap font-medium" title={cycleDays(c)}>
            {cycleSpan(c)}
          </span>
          <span className="mtb-cell-secondary">
            {dayCount(c)} {dayCount(c) === 1 ? "day" : "days"} · {campusLabel(c.campus)}
          </span>
        </span>
      ),
    },
    {
      key: "name",
      header: "Exam or test",
      minWidth: 250,
      render: (c) => {
        const meta = [c.typeName, wingText(c), c.note].filter(Boolean).join(" · ");
        return (
          <span className="grid min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{c.name}</span>
              <StatusBadge status="neutral" dot={false} className={c.kind === "TEST" ? undefined : "exm-badge-slate"}>
                {KIND_LABEL[c.kind]}
              </StatusBadge>
            </span>
            <span className="mtb-cell-secondary exm-clip" title={meta}>
              {meta}
            </span>
          </span>
        );
      },
    },
    {
      key: "progress",
      header: "Set up and declared",
      width: 240,
      render: (c) => {
        // the bar is the share of the set-up exams already declared, as on the board
        const pct = c.exams ? Math.round((c.declared / c.exams) * 100) : 0;
        return (
          <span className="grid gap-1.5">
            <span className="mtb-num text-small">
              {c.covered === 0 ? (
                <>
                  0 of {c.sections} {c.sections === 1 ? "section" : "sections"} set up
                </>
              ) : (
                <>
                  {c.covered} of {c.sections} {c.sections === 1 ? "section" : "sections"} · {c.declared} of {c.exams} declared
                </>
              )}
            </span>
            <span className="mtb-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of the set-up ${word(c, 2)} declared`}>
              <span style={{ width: `${pct}%` }} />
            </span>
          </span>
        );
      },
    },
    { key: "status", header: "Status", width: 120, render: (c) => <StatusBadge status={STATUS[c.status].tone} dot={false}>{STATUS[c.status].label}</StatusBadge> },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      // three small text buttons of one style (the exams, Change, Remove), so the column needs less room (07-Dec-2026)
      width: editable ? 236 : 116,
      render: (c) => (
        <span className="flex items-center justify-end gap-0.5 whitespace-nowrap">
          <Link to="/exams" search={{ cycle: c.id } as never} className={buttonClassName({ size: "sm", variant: "ghost", className: "px-2.5 text-brand-ink" })} onClick={(e) => e.stopPropagation()}>
            {c.exams === 0 ? `No ${word(c, 0)}` : `${c.exams} ${word(c, c.exams)}`}
          </Link>
          {editable && (
            <>
              <Button size="sm" variant="ghost" className="px-2.5 text-brand-ink" aria-label={`Change ${c.name}`} onClick={(e) => { e.stopPropagation(); setEditing(c); }}>
                Change
              </Button>
              <Button size="sm" variant="ghost" className="px-2.5 text-danger-ink" aria-label={`Remove ${c.name}`} onClick={(e) => { e.stopPropagation(); setRemoving(c); }}>
                Remove
              </Button>
            </>
          )}
        </span>
      ),
    },
  ];

  return (
    <ExamsScreen>
      <PageHeader
        title="Exam calendar"
        actions={
          <>
            {data && all.length > 0 && (
              <Button icon="printer" onClick={() => setPrinting((p) => !p)}>
                {printing ? "Hide print preview" : "Print"}
              </Button>
            )}
            {editable && (
              <Button variant="primary" icon="plus" onClick={() => setEditing("new")}>
                Add to the calendar
              </Button>
            )}
          </>
        }
      />
      <ExamsNav />
      {cal.isError && <LoadError what="The exam calendar" error={cal.error} onRetry={() => void cal.refetch()} />}

      {/* names, not figures: a title-size line that wraps to two lines at most, instead of the 28px figure that ran
          out of the tile (07-Dec-2026); icons green, blue and brand as on the board */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="exm-tone-success contents">
          <StatCard
            label="Under way"
            icon="clock"
            loading={cal.isLoading}
            value={<TileText>{now.length ? now.map((c) => c.name).join(", ") : "Nothing now"}</TileText>}
            foot={now.length ? `Until ${formatDate(now[0]!.to)} · ${wingText(now[0]!)}` : "No exam or test is on today"}
          />
        </div>
        <StatCard
          label="Coming up"
          icon="calendar"
          tone="info"
          loading={cal.isLoading}
          value={<TileText>{next ? next.name : "Nothing planned"}</TileText>}
          foot={next ? `From ${formatDate(next.from)}${upcoming.length > 1 ? ` · ${upcoming.length - 1} more after it` : ""}` : editable ? "Add the next exam or test" : "—"}
        />
        <StatCard label={`Session ${formatSession(ctx.session)}`} icon="exams" loading={cal.isLoading} value={<TileText>{`${exams} ${exams === 1 ? "exam" : "exams"} · ${tests} ${tests === 1 ? "test" : "tests"}`}</TileText>} foot="On the calendar" />
      </div>

      <Panel
        id="exam-calendar"
        title="Assessment cycles"
        description="The days of each exam and test of the session. Exams set up in Exams fall under a cycle of their type when their first paper is on one of its days."
        rise={1}
        flush
      >
        {cal.isLoading ? (
          <div className="px-5 pb-5">
            <Skeleton height={220} />
          </div>
        ) : (
          <DataTable
            caption={`Exam calendar, ${campusLabel(ctx.campus)}, Session ${formatSession(ctx.session)}`}
            columns={columns}
            rows={rows}
            searchable={false}
            onRowClick={editable ? (c) => setEditing(c) : undefined}
            rowClassName={(c) => (c.status === "ON" ? "exm-row-now" : undefined)}
            toolbar={
              // exams or tests (with how many of each) on the left, the wing with its visible label on the right
              <>
                <Segmented
                  aria-label="Exams or tests"
                  value={kind}
                  onChange={(v) => setKind(v === "EXAMS" ? "EXAMS" : v === "TESTS" ? "TESTS" : "ALL")}
                  options={[
                    { value: "ALL", label: `All · ${inWing.length}` },
                    { value: "EXAMS", label: `Exams · ${wingExams}` },
                    { value: "TESTS", label: `Tests · ${inWing.length - wingExams}` },
                  ]}
                />
                {(data?.levels.length ?? 0) > 1 && (
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <label htmlFor="exam-calendar-wing" className="text-small font-medium text-ink-muted">
                      Wing
                    </label>
                    <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
                      <Select id="exam-calendar-wing" value={wing} onChange={(e) => setWing(e.target.value)} options={[{ value: "", label: "Every wing" }, ...(data?.levels ?? []).map((l) => ({ value: l.id, label: `${l.name} wing` }))]} />
                    </div>
                  </div>
                )}
              </>
            }
            empty={
              <EmptyState
                icon="calendar"
                title={all.length ? "Nothing matches" : `Nothing on the exam calendar for ${formatSession(ctx.session)}`}
                description={all.length ? "Choose all, or another wing." : editable ? "Add each exam and test with its first and last day: Mid Term, Final Term, Weekly, Fortnightly or Monthly Test." : "The exam office adds the session's exams and tests here."}
                action={editable && !all.length ? <Button variant="primary" onClick={() => setEditing("new")}>Add to the calendar</Button> : undefined}
              />
            }
          />
        )}
      </Panel>
      {data && !editable && !data.readOnly && <p className="m-0 text-small text-ink-muted">The exam office changes the exam calendar.</p>}

      {printing && data && (
        <div className="grid gap-4">
          <PrintBar description={`Exam calendar · A4 portrait · ${rows.length} ${rows.length === 1 ? "exam or test" : "exams and tests"}`} onClose={() => setPrinting(false)} />
          <PrintSheet paper="A4" label="Exam calendar preview">
            <article className="exams-doc exams-doc-a4" aria-label="Exam calendar">
              <DocHead campus={campus} title="Exam Calendar" sub={`Session ${formatSession(ctx.session)}${wing ? ` · ${data.levels.find((l) => l.id === wing)?.name ?? ""} wing` : ""}${kind === "ALL" ? "" : kind === "EXAMS" ? " · Exams" : " · Tests"}`} />
              <table>
                <thead>
                  <tr>
                    <th className="n" style={{ width: "10.5mm" }}>
                      Sr.
                    </th>
                    <th>Exam or test</th>
                    <th style={{ width: "18.5mm" }}>Kind</th>
                    <th style={{ width: "24mm" }}>Wing</th>
                    <th style={{ width: "32mm" }}>From</th>
                    <th style={{ width: "32mm" }}>To</th>
                    <th className="n" style={{ width: "14mm" }}>
                      Days
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c, i) => (
                    <tr key={c.id}>
                      <td className="n">{i + 1}</td>
                      <td>
                        {c.name}
                        {c.note ? <span style={{ color: "#555" }}> · {c.note}</span> : null}
                      </td>
                      <td>{typeNote(c) ? `${KIND_LABEL[c.kind]} · ${typeNote(c)}` : KIND_LABEL[c.kind]}</td>
                      <td>{c.levelName ?? "Every wing"}</td>
                      <td className="nw">{`${formatWeekday(c.from).slice(0, 3)} ${formatDate(c.from)}`}</td>
                      <td className="nw">{`${formatWeekday(c.to).slice(0, 3)} ${formatDate(c.to)}`}</td>
                      <td className="n">{dayCount(c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="exams-doc-key">Printed {printedOn()}. Paper-wise dates are on each class's date sheet.</p>
              <div className="exams-doc-signs exams-doc-signs-ends">
                <div>Controller of examinations</div>
                <div>Principal</div>
              </div>
            </article>
          </PrintSheet>
        </div>
      )}

      {editing && data && <CycleEditor calendar={data} cycle={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {removing && (
        <ConfirmDialog
          open
          onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing)}
          title={`Remove ${removing.name} from the calendar?`}
          message={removing.exams > 0 ? `Its ${removing.exams} ${removing.exams === 1 ? (removing.kind === "TEST" ? "test stays" : "exam stays") : removing.kind === "TEST" ? "tests stay" : "exams stay"} as they are, with their marks; they are only no longer listed under it.` : "No exam has been set up in it yet."}
          confirmLabel="Remove"
          tone="danger"
          loading={remove.isPending}
          loadingLabel="Removing…"
          error={remove.isError ? errorText(remove.error) : undefined}
        />
      )}
    </ExamsScreen>
  );
}

/** A stat tile's value that is a name, not a figure: title size, at most two lines. */
function TileText({ children }: { children: string }) {
  return (
    <span className="line-clamp-2 text-title-2" title={children}>
      {children}
    </span>
  );
}

function CycleEditor({ calendar, cycle, onClose }: { calendar: ExamsCalendar; cycle: ExamsCycle | null; onClose: () => void }) {
  const ctx = useCtx();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ExamsCycleInput>({
    typeId: cycle?.typeId ?? "",
    name: cycle && cycle.name !== cycle.typeName ? cycle.name : "",
    from: cycle?.from ?? "",
    to: cycle?.to ?? "",
    levelId: cycle?.levelId ?? null,
    note: cycle?.note ?? "",
  });
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<ExamsCycleInput>) => setForm((f) => ({ ...f, ...patch }));
  const type = calendar.types.find((t) => t.id === form.typeId);
  const errs: Partial<Record<keyof ExamsCycleInput, string>> = {};
  if (!form.typeId) errs.typeId = "Choose what this is: an exam or a test.";
  if (!form.from) errs.from = "Choose the first day.";
  if (!form.to) errs.to = "Choose the last day.";
  else if (form.from && form.to < form.from) errs.to = "The last day can't be before the first day.";
  else if (form.from && dayCount({ from: form.from, to: form.to }) > 121) errs.to = "An exam period can be at most 120 days long.";
  if (form.name.trim().length > 80) errs.name = "Keep the name under 80 letters.";
  if (form.note.trim().length > 300) errs.note = "Keep the note under 300 letters.";
  const valid = Object.keys(errs).length === 0;
  const save = useMutation({
    mutationFn: () => examsApi.saveCycle(ctx, { ...form, name: form.name.trim(), note: form.note.trim(), ...(cycle ? { rowVer: cycle.rowVer } : {}) }, cycle?.id),
    onSuccess: (next) => {
      queryClient.setQueryData(examsQueries.calendar(ctx).queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast({ title: cycle ? "Exam calendar changed" : "Added to the exam calendar", message: `${form.name.trim() || type?.name || ""} · ${cycleDays({ from: form.from as IsoDate, to: form.to as IsoDate })}` });
      onClose();
    },
  });
  const group = (k: "TERM" | "TEST" | "BOARD", label: string) => {
    const list = calendar.types.filter((t) => t.kind === k);
    return list.length ? [{ value: `__${k}`, label: `— ${label} —`, disabled: true }, ...list.map((t) => ({ value: t.id, label: t.name }))] : [];
  };
  const today = examsToday();
  const contextLine = useContextLine();
  // As on the ExamCalendarAdd board (07-Dec-2026): the campus and session under the title; what an entry does in the
  // blue note at the end of the form.
  return (
    <SidePanel
      open
      onClose={onClose}
      title={cycle ? `Change ${cycle.name}` : "Add to the exam calendar"}
      description={contextLine}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (valid) save.mutate();
            }}
          >
            {cycle ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Select
          label="What is it"
          required
          value={form.typeId}
          onChange={(e) => set({ typeId: e.target.value })}
          error={tried ? errs.typeId : undefined}
          help={type ? (type.kind === "TEST" ? "A test: counted under “Tests”." : type.kind === "TERM" ? "An exam: counted under “Exams”." : "A board exam.") : "Mid Term or Final Term is an exam; weekly, fortnightly and monthly tests are tests."}
          options={[{ value: "", label: "Choose an exam or test…" }, ...group("TERM", "Exams"), ...group("TEST", "Tests"), ...group("BOARD", "Board exams")]}
        />
        <Input label="Name on the calendar" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={type?.name ?? "For example Fortnightly Test 3"} help={`Leave it empty to use “${type?.name ?? "the type's name"}”. Number tests to tell them apart, for example “Fortnightly Test 3”.`} error={tried ? errs.name : undefined} />
        <div className="grid gap-3 sm:grid-cols-2">
          <DatePicker label="First day" required value={form.from || null} onValueChange={(v) => set({ from: v ?? "", ...(v && (!form.to || form.to < v) ? { to: v } : {}) })} today={today} error={tried ? errs.from : undefined} />
          <DatePicker label="Last day" required value={form.to || null} onValueChange={(v) => set({ to: v ?? "" })} today={today} {...(form.from ? { minDate: form.from as IsoDate } : {})} error={tried ? errs.to : undefined} />
        </div>
        {form.from && form.to && !errs.to && (
          <p className="mb-0 -mt-2.5 flex items-center gap-1.5 text-small font-medium text-brand-ink" aria-live="polite">
            <Icon name="calendar" size={16} />
            {cycleDays({ from: form.from as IsoDate, to: form.to as IsoDate })} · {dayCount({ from: form.from, to: form.to })} {dayCount({ from: form.from, to: form.to }) === 1 ? "day" : "days"}
          </p>
        )}
        <Select label="Wing" value={form.levelId ?? ""} onChange={(e) => set({ levelId: e.target.value || null })} help="Every wing, or only one wing's classes (for example Montessori)." options={[{ value: "", label: "Every wing" }, ...calendar.levels.map((l) => ({ value: l.id, label: `${l.name} wing` }))]} />
        <Textarea label="Note" value={form.note} onChange={(e) => set({ note: e.target.value })} rows={2} placeholder="Optional, for example “Papers from 8:00 AM”" error={tried ? errs.note : undefined} />
        {save.isError && <Banner tone="danger">{errorText(save.error)}</Banner>}
        <Banner tone="info" role="note">
          Exams of its type whose first paper falls on these days are listed under it. It shows on the school calendar and the dashboard too. Paper dates are set on each exam's date sheet.
        </Banner>
      </div>
    </SidePanel>
  );
}
