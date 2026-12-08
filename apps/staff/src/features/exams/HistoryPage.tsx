import { EXAMS_CATEGORY_LABEL, EXAMS_RESULT_LABEL, examsQueries, type ExamsHistoryEntry, type ExamsMark, type ExamsPreviousResult, type ExamsStudentHistory, photoUrl } from "@mtb/api";
import { formatDate, formatMobile, formatPercent, formatSession, type IsoDate } from "@mtb/domain";
import { AreaChart, Avatar, Banner, Button, buttonClassName, Checkbox, DataTable, DatePicker, EmptyState, Icon, Input, Panel, Segmented, Select, Skeleton } from "@mtb/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type CSSProperties } from "react";
import { useDebouncedValue } from "../../app/debounce";
import { campusLabel } from "../../app/shell/campus";
import { PageHeader } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { DocHead, printedOn, sessionLong, splitSection } from "./print/docs";
import { PrintSheet, printNow } from "./print/PrintSheet";
import { ExamsNav, ExamsScreen, examsToday, LoadError, markText, ordinal, PrintBar, ResultBadge } from "./shared";

/** Why an entry has no %: withheld, or declared in the old system with marks missing ("—"). Null when it has one. */
const noPercent = (e: Pick<ExamsHistoryEntry, "percent" | "result">) => (e.percent !== null ? null : e.result === "WITHHELD" ? "Withheld" : "—");

type PrintKind = "history" | "papers" | "monthly";

/** One paper of one exam, for the paper-by-paper view. */
interface PaperLine {
  id: string;
  date: IsoDate;
  subject: string;
  exam: string;
  mark: ExamsMark;
  max: number;
  percent: number | null;
  grade: string | null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;
const monthEnd = (m: string): IsoDate => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
/** The exam type's name, or the kind for exams without a type. */
const typeKey = (e: ExamsHistoryEntry) => e.typeName ?? EXAMS_CATEGORY_LABEL[e.category];
/** The type after the exam's date, unless the exam's name already says it ("Monthly Test 2"). */
const typeAfter = (e: ExamsHistoryEntry) => (e.exam.toLowerCase().includes(typeKey(e).toLowerCase()) ? "" : `${typeKey(e)} · `);
/** A paper's date, or the exam's start date when the paper has none. */
const paperDate = (e: ExamsHistoryEntry, s: ExamsHistoryEntry["subjects"][number]) => s.date ?? e.startDate;
/** A mark as printed on history sheets: number, A, L or a dash. */
const sheetMark = (m: ExamsMark) => (m === null ? "—" : String(m));

/** "950 / 1,100", or what is known of it on a migrated entry. */
const previousMarks = (r: ExamsPreviousResult) => (r.obtained === null || !r.total ? (r.total ? `— / ${r.total}` : "—") : `${r.obtained} / ${r.total}`);
const previousPercent = (r: ExamsPreviousResult) => (r.obtained === null || !r.total ? "—" : formatPercent((r.obtained / r.total) * 100));

/**
 * A student's academic history: every declared result across sessions, with the trend, filters and prints; and, since
 * the change request of 03-Dec-2026, the previous academic details on the student's record (what they passed before MTB).
 */
export function HistoryPage({ id, onPick }: { id: string | undefined; onPick: (id: string | undefined) => void }) {
  const ctx = useCtx();
  const [q, setQ] = useState("");
  const deferred = useDebouncedValue(q);
  const hits = useQuery({ ...examsQueries.searchPeople(ctx, deferred), placeholderData: keepPreviousData });
  const history = useQuery(examsQueries.history(ctx, id ?? ""));
  const [view, setView] = useState("chart");
  const [printing, setPrinting] = useState<PrintKind | null>(null);
  const [session, setSession] = useState("");
  const [types, setTypes] = useState<string[] | null>(null);
  const [from, setFrom] = useState<IsoDate | null>(null);
  const [to, setTo] = useState<IsoDate | null>(null);

  const all = history.data?.entries ?? [];
  const previous = history.data?.previous ?? [];
  const allTypes = [...new Set(all.map(typeKey))].sort();
  const ticked = types ?? allTypes;
  const sessions = [...new Set(all.map((e) => e.session))].sort((a, b) => b - a);
  const months = [...new Set(all.flatMap((e) => e.subjects.map((s) => paperDate(e, s).slice(0, 7))))].sort();
  const badRange = from && to && from > to;
  // Exams in the filters: session, exam type and dates (an exam counts when any of its papers falls in the dates).
  const entries = all.filter(
    (e) =>
      (!session || String(e.session) === session) &&
      ticked.includes(typeKey(e)) &&
      (badRange || e.subjects.some((s) => (!from || paperDate(e, s) >= from) && (!to || paperDate(e, s) <= to)) || e.subjects.length === 0),
  );
  const papers: PaperLine[] = entries
    .flatMap((e) =>
      e.subjects
        .filter((s) => badRange || ((!from || paperDate(e, s) >= from) && (!to || paperDate(e, s) <= to)))
        .map((s) => ({ id: `${e.examId}-${s.subjectId}`, date: paperDate(e, s), subject: s.name, exam: e.exam, mark: s.mark, max: s.max, percent: s.percent ?? null, grade: s.grade ?? null })),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.subject.localeCompare(b.subject));
  const counts = { tests: papers.filter((p) => p.mark !== null).length, absent: papers.filter((p) => p.mark === "A").length, leave: papers.filter((p) => p.mark === "L").length };
  const filtered = Boolean(session) || ticked.length !== allTypes.length || Boolean(from) || Boolean(to);
  const pickMonth = (m: string) => {
    if (!m) {
      setFrom(null);
      setTo(null);
      return;
    }
    setFrom(`${m}-01`);
    setTo(monthEnd(m));
  };
  const monthPicked = from && to && from.endsWith("-01") && months.find((m) => from === `${m}-01` && to === monthEnd(m));

  return (
    <ExamsScreen>
      {/* the way back to the exams over the title, as on the Student history board (07-Dec-2026) */}
      <div className="grid gap-1">
        <Link to="/exams" className={buttonClassName({ size: "sm", variant: "ghost", className: "-ms-2.5 justify-self-start px-2.5 text-body text-brand-ink" })}>
          <Icon name="chevronLeft" size={16} />
          Back to Exams
        </Link>
        <PageHeader title="Student history" />
      </div>
      <ExamsNav />
      <Panel id="history-search" title="Find a student" description="Search by name or G.R. number. Results from every session are shown, declared results only." rise={0}>
        <div className="grid gap-3">
          <div className="max-w-md">
            <Input aria-label="Search students" icon="search" placeholder="A name or G.R. number" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {deferred.trim().length >= 2 &&
            (hits.isLoading ? (
              <Skeleton height={60} />
            ) : hits.isError ? (
              <LoadError what="Students" error={hits.error} onRetry={() => void hits.refetch()} />
            ) : (hits.data ?? []).length === 0 ? (
              <p className="m-0 text-small text-ink-muted">No student in any exam matches “{deferred}”.</p>
            ) : (
              // cards of one size, as many to a row as fit; the one shown is framed in brand (board, 07-Dec-2026)
              <ul className="exm-picks">
                {hits.data!.map((p, i) => (
                  <li key={p.id} className="mtb-slide-in" style={{ "--i": i } as CSSProperties}>
                    {p.university ? (
                      // A university student: their transcript and assessment history are under University.
                      <Link to="/exams/university" search={{ semester: p.university.semesterId, tab: "transcript", student: p.id, view: "history" } as never} className="exm-pick">
                        <Avatar src={photoUrl.student(p.id)} name={p.name} />
                        <span className="grid min-w-0">
                          <span className="truncate font-medium">{p.name}</span>
                          <span className="text-small text-ink-muted">
                            {p.classSection} · <span className="mtb-mono">{p.id}</span> · opens University history
                          </span>
                        </span>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        aria-pressed={p.id === id}
                        onClick={() => {
                          onPick(p.id);
                          setTypes(null);
                          setSession("");
                          setFrom(null);
                          setTo(null);
                        }}
                        className="exm-pick"
                      >
                        <Avatar src={photoUrl.student(p.id)} name={p.name} />
                        <span className="grid min-w-0">
                          <span className="truncate font-medium">{p.name}</span>
                          <span className="text-small text-ink-muted">
                            {p.classSection} · <span className="mtb-mono">{p.id}</span>
                            {ctx.campus === "ALL" ? ` · ${campusLabel(p.campus)}` : ""}
                          </span>
                        </span>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </div>
      </Panel>

      {!id ? (
        <div className="mtb-card">
          <EmptyState icon="trendUp" title="Choose a student" description="Their results from every exam and session appear here, with how they changed over time." />
        </div>
      ) : history.isLoading ? (
        <Skeleton height={320} />
      ) : history.isError ? (
        <LoadError what="This student's history" error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data ? (
        <>
          <Panel
            id="history-person"
            title={history.data.person.name}
            description={
              <>
                {history.data.person.father ? `Father: ${history.data.person.father} · ` : ""}
                {history.data.person.classSection}
                {history.data.person.group ? ` · ${history.data.person.group}` : ""} · <span className="mtb-mono">{history.data.person.id}</span> · {campusLabel(history.data.person.campus)}
              </>
            }
            rise={1}
            actions={
              <>
                {history.data.person.hasProfile && (
                  <Link to="/students/$grNo" params={{ grNo: history.data.person.id }} className={buttonClassName({ size: "sm" })}>
                    Student profile
                  </Link>
                )}
                <Segmented
                  aria-label="Show history as"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "chart", label: "Chart" },
                    { value: "table", label: "By exam" },
                    { value: "papers", label: "Paper by paper" },
                  ]}
                />
                <Button size="sm" icon="printer" onClick={() => setPrinting((p) => (p ? null : view === "papers" ? "papers" : "history"))}>
                  {printing ? "Hide print" : "Print"}
                </Button>
              </>
            }
          >
            {all.length === 0 ? (
              <EmptyState icon="exams" title="No declared results yet" description="Drafts never show here. Results appear once they are declared." />
            ) : (
              <div className="grid gap-4">
                {/* the filters on a soft panel: session, month and dates in one row, the exam types on one line, then
                    the counts as small tiles (Student history board, 07-Dec-2026) */}
                <div className="exm-filters">
                  <div className="exm-filter-row">
                    <Select label="Session" value={session} onChange={(e) => setSession(e.target.value)} options={[{ value: "", label: "Every session" }, ...sessions.map((s) => ({ value: String(s), label: formatSession(s) }))]} />
                    <Select label="Month" value={monthPicked || ""} onChange={(e) => pickMonth(e.target.value)} options={[{ value: "", label: from || to ? "Dates below" : "Any month" }, ...months.map((m) => ({ value: m, label: monthLabel(m) }))]} />
                    <DatePicker label="From" value={from} onValueChange={setFrom} today={examsToday()} />
                    <DatePicker label="To" value={to} onValueChange={setTo} today={examsToday()} error={badRange ? "Choose a date on or after the first one." : undefined} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
                    <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 border-0 p-0">
                      <legend className="mtb-label float-left me-1">Exam types</legend>
                      <Checkbox label="Check all" checked={ticked.length === allTypes.length} indeterminate={ticked.length > 0 && ticked.length < allTypes.length} onChange={(e) => setTypes(e.target.checked ? null : [])} />
                      {allTypes.map((t) => (
                        <Checkbox key={t} label={t} checked={ticked.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...ticked, t] : ticked.filter((x) => x !== t))} />
                      ))}
                    </fieldset>
                    {filtered && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="x"
                        onClick={() => {
                          setSession("");
                          setTypes(null);
                          setFrom(null);
                          setTo(null);
                        }}
                      >
                        Clear filters
                      </Button>
                    )}
                  </div>
                  <dl className="exm-counts" aria-label="Counts in these filters">
                    {(
                      [
                        ["Exams", entries.length],
                        ["No. of tests (papers)", counts.tests],
                        ["No. of absents", counts.absent],
                        ["No. of leaves", counts.leave],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {entries.length === 0 ? (
                  <EmptyState icon="filter" title="Nothing in these filters" description="Tick more exam types or widen the dates." />
                ) : view === "chart" ? (
                  <AreaChart<ExamsHistoryEntry>
                    data={[...entries].reverse().filter((e) => e.percent !== null)}
                    value={(e) => e.percent ?? 0}
                    axisLabel={(e) => formatDate(e.startDate).slice(3)}
                    formatAxis={(v) => `${v}%`}
                    peakLabel={(e) => formatPercent(e.percent ?? 0)}
                    tooltip={(e) => (
                      <>
                        <div className="mtb-chart-tip-title">{e.exam}</div>
                        <div className="mtb-chart-tip-value">{noPercent(e) ?? formatPercent(e.percent ?? 0)}</div>
                        <div className="mtb-chart-tip-row">
                          <span>Grade</span>
                          <span>{e.grade ?? "—"}</span>
                        </div>
                        <div className="mtb-chart-tip-row">
                          <span>Position</span>
                          <span>{e.position ? `${ordinal(e.position)} in ${e.classSection}` : "—"}</span>
                        </div>
                      </>
                    )}
                    describe={(e) => `${e.exam}: ${noPercent(e)?.toLowerCase() ?? formatPercent(e.percent ?? 0)}, grade ${e.grade ?? "none"}`}
                    label={`${history.data.person.name}'s percentage in each declared exam, oldest first`}
                  />
                ) : view === "papers" ? (
                  <PaperTable papers={papers} />
                ) : (
                  <HistoryTable entries={entries} />
                )}
              </div>
            )}
          </Panel>
          {view === "chart" && entries.length > 0 && (
            <Panel id="history-table" title="Every result" description="Newest first. Open a subject breakdown in the exam's results." rise={2} flush>
              <HistoryTable entries={entries} />
            </Panel>
          )}
          {/* after "Every result", so the chart and its own table stay together (07-Dec-2026) */}
          {previous.length > 0 && (
            <Panel id="history-previous" title="Previous academic details" description="Before MTB: board exams and class results on the student's record, oldest first. They are corrected on the student's profile." rise={3} flush>
              <DataTable
                caption="Previous academic details"
                rows={previous.map((r) => ({ ...r, id: `${r.exam}-${r.year ?? ""}` }))}
                stickyHeader={false}
                density="dense"
                columns={[
                  { key: "exam", header: "Examination passed", render: (r) => <span className="mtb-cell-primary">{r.exam}</span> },
                  { key: "board", header: "Board, university or school", render: (r) => r.board || "—" },
                  { key: "year", header: "Year", width: 80, align: "right", render: (r) => <span className="tabular-nums">{r.year ?? "—"}</span> },
                  { key: "rollNo", header: "Roll no.", width: 130, render: (r) => (r.rollNo ? <span className="mtb-mono">{r.rollNo}</span> : <span className="text-ink-muted">—</span>) },
                  { key: "marks", header: "Marks", width: 130, align: "right", render: (r) => <span className="tabular-nums">{previousMarks(r)}</span> },
                  { key: "pct", header: "%", width: 90, align: "right", render: (r) => <span className="font-semibold tabular-nums">{previousPercent(r)}</span> },
                ]}
              />
            </Panel>
          )}
          {printing && (
            // the preview bar of the boards: what is shown, what to print, Close preview and Print (07-Dec-2026)
            <div className="grid gap-4">
              <PrintBar
                description={`${history.data.person.name} · ${printing === "monthly" && entries.length > 3 ? "A4 landscape" : "A4 portrait"} · ${printing === "papers" ? `${papers.length} ${papers.length === 1 ? "paper" : "papers"}` : `${entries.length} ${entries.length === 1 ? "exam" : "exams"}`}`}
                onPrint={printNow}
                printDisabled={entries.length === 0}
                onClose={() => setPrinting(null)}
                controls={
                  <Segmented
                    aria-label="What to print"
                    value={printing}
                    onChange={(v) => setPrinting(v === "papers" ? "papers" : v === "monthly" ? "monthly" : "history")}
                    options={[
                      { value: "history", label: "Academic history" },
                      { value: "papers", label: "Paper by paper" },
                      { value: "monthly", label: "Test summary" },
                    ]}
                  />
                }
              />
              {entries.length === 0 ? (
                <Banner tone="info">Nothing to print in these filters.</Banner>
              ) : (
                <PrintSheet paper={printing === "monthly" && entries.length > 3 ? "A4L" : "A4"} label="History print preview">
                  {printing === "history" && <AcademicHistoryDoc data={history.data} entries={entries} />}
                  {printing === "papers" && <PaperHistoryDoc data={history.data} papers={papers} counts={counts} session={session} from={from} to={to} />}
                  {printing === "monthly" && <TestSummaryDoc data={history.data} entries={entries} session={session} wide={entries.length > 3} />}
                </PrintSheet>
              )}
            </div>
          )}
        </>
      ) : null}
    </ExamsScreen>
  );
}

function HistoryTable({ entries }: { entries: ExamsHistoryEntry[] }) {
  return (
    <DataTable<ExamsHistoryEntry & { id: string }> searchable={false}
      caption="Results by exam"
      rows={entries.map((e) => ({ ...e, id: e.examId }))}
      density="dense"
      columns={[
        {
          key: "exam",
          header: "Exam",
          render: (e) => (
            <span className="grid">
              <Link to="/exams/$examId/results" params={{ examId: e.examId }} className="mtb-cell-primary text-brand-ink underline-offset-2 hover:underline">
                {e.exam}
              </Link>
              <span className="mtb-cell-secondary">
                {typeAfter(e)}
                <span className="mtb-num">{formatDate(e.startDate)}</span> · {formatSession(e.session)}
              </span>
            </span>
          ),
        },
        { key: "cs", header: "Class", width: 80, render: (e) => <span className="whitespace-nowrap">{e.classSection}</span> },
        { key: "total", header: "Total", align: "right", width: 110, render: (e) => <span className="mtb-num">{`${e.obtained} / ${e.max}`}</span> },
        { key: "pct", header: "%", align: "right", width: 80, render: (e) => (e.percent === null ? "—" : <span className="mtb-num font-semibold">{formatPercent(e.percent)}</span>) },
        { key: "grade", header: "Grade", width: 70, render: (e) => e.grade ?? "—" },
        { key: "pos", header: "Position", align: "right", width: 200, render: (e) => (e.position ? `${ordinal(e.position)} in section${e.classPosition ? ` · ${ordinal(e.classPosition)} in class` : ""}` : "—") },
        { key: "result", header: "Result", width: 100, render: (e) => <ResultBadge result={e.result} /> },
      ]}
    />
  );
}

function PaperTable({ papers }: { papers: PaperLine[] }) {
  return (
    <DataTable<PaperLine> searchable={false}
      caption="Every paper"
      rows={papers}
      density="dense"
      maxHeight={520}
      empty={<EmptyState icon="filter" title="No papers in these dates" description="Widen the dates." />}
      columns={[
        { key: "date", header: "Date", width: 120, render: (p) => <span className="mtb-num">{formatDate(p.date)}</span> },
        { key: "subject", header: "Subject", render: (p) => <span className="mtb-cell-primary">{p.subject}</span> },
        { key: "exam", header: "Exam", render: (p) => p.exam },
        { key: "obt", header: "Obt. marks", align: "right", width: 100, render: (p) => (p.mark === "A" || p.mark === "L" ? <span className="font-semibold text-danger-ink">{p.mark}</span> : markText(p.mark)) },
        { key: "max", header: "Total marks", align: "right", width: 100, render: (p) => p.max },
        { key: "pct", header: "%age", align: "right", width: 80, render: (p) => (p.percent === null ? "—" : formatPercent(p.percent)) },
        { key: "grade", header: "Grade", width: 70, render: (p) => p.grade ?? "—" },
      ]}
    />
  );
}

/** Student details block shared by the history prints. */
function PersonBlock({ person, session, extra }: { person: ExamsStudentHistory["person"]; session: string; extra?: Array<[string, string]> }) {
  const [cls, sec] = person.classSection.split("-");
  const items: Array<[string, string]> = [
    ["G.R. No.", person.id],
    ["Name", person.name],
    ["Father's name", person.father ?? "—"],
    ["Class", cls === "Prep" ? "Prep" : `Class ${cls}`],
    ["Section", sec ?? person.classSection],
    ["Session", session ? formatSession(Number(session)) : "Every session"],
    ...(person.group ? ([["Group", person.group]] as Array<[string, string]>) : []),
    ...(extra ?? []),
  ];
  return (
    <dl className="exams-doc-info">
      {items.map(([k, v]) => (
        <div key={k} style={k === "Address" ? { gridColumn: "span 3" } : undefined}>
          <dt>{k}</dt>
          <dd className={k === "G.R. No." || k === "Contact no." ? "mtb-mono" : undefined} style={k === "Address" ? { fontWeight: 400 } : undefined}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function AcademicHistoryDoc({ data, entries }: { data: ExamsStudentHistory; entries: ExamsHistoryEntry[] }) {
  return (
    <article className="exams-doc exams-doc-a4" aria-label="Academic history">
      <DocHead campus={data.person.campus} title="Academic history" sub={`${data.person.name} · ${data.person.id}${data.person.group ? ` · ${data.person.group}` : ""}`} />
      {(data.previous ?? []).length > 0 && (
        <section style={{ marginBottom: "4mm", breakInside: "avoid" }}>
          <p style={{ margin: "0 0 1mm" }}>
            <b>Previous academic details</b> · before MTB
          </p>
          <table>
            <tbody>
              <tr>
                {/* figures (year, marks, %) right-aligned under right-aligned headings */}
                {(["Examination passed", "Board, university or school", "Year", "Roll no.", "Marks", "%"] as const).map((h) => (
                  <th key={h} className={h === "Year" || h === "Marks" || h === "%" ? "n" : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
              {data.previous.map((r) => (
                <tr key={`${r.exam}-${r.year ?? ""}`}>
                  <td>{r.exam}</td>
                  <td>{r.board || "—"}</td>
                  <td className="n">{r.year ?? "—"}</td>
                  <td>{r.rollNo || "—"}</td>
                  <td className="n">{previousMarks(r)}</td>
                  <td className="n">{previousPercent(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {entries.map((e) => (
        <section key={e.examId} style={{ marginBottom: "4mm", breakInside: "avoid" }}>
          <p style={{ margin: "0 0 1mm" }}>
            <b>{e.exam}</b> · {e.classSection} · Session {formatSession(e.session)} · {e.obtained}/{e.max} · {noPercent(e) ?? formatPercent(e.percent ?? 0)} · Grade {e.grade ?? "—"} · {e.position ? `${ordinal(e.position)} in section` : ""} · {EXAMS_RESULT_LABEL[e.result]}
          </p>
          <table>
            <tbody>
              <tr>
                {e.subjects.map((s) => (
                  <th key={s.subjectId} className="c">
                    {s.name}
                  </th>
                ))}
              </tr>
              <tr>
                {e.subjects.map((s) => (
                  <td key={s.subjectId} className="c">
                    {markText(s.mark)} / {s.max}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>
      ))}
      <p className="exams-doc-key">Declared results only. Printed {printedOn()}.</p>
      <div className="exams-doc-signs">
        <div />
        <div>Controller of examinations</div>
        <div>Principal</div>
      </div>
    </article>
  );
}

/**
 * The old Student History Report: GR No. / Name / Father / Group on the left and Section / Session / Class on the
 * right with ruled lines, the photo box, No. of Tests / Absents / Leaves, then one row per paper.
 */
function PaperHistoryDoc({ data, papers, counts, session, from, to }: { data: ExamsStudentHistory; papers: PaperLine[]; counts: { tests: number; absent: number; leave: number }; session: string; from: IsoDate | null; to: IsoDate | null }) {
  const { cls, sec } = splitSection(data.person.classSection);
  const line = (label: string, value: string) => (
    <>
      <b>{label}</b>
      <span>{value}</span>
    </>
  );
  return (
    <article className="exams-doc exams-doc-a4" aria-label="Student history report">
      <DocHead campus={data.person.campus} title="Student History Report" sub={from || to ? `${from ? formatDate(from) : "Start"} to ${to ? formatDate(to) : printedOn()}` : undefined} />
      <div className="exams-hist-head">
        <div className="exams-hist-info">
          {line("GR No.", data.person.id)}
          {line("Section:", sec)}
          {line("Name:", data.person.name)}
          <span />
          <span />
          {line("Father:", data.person.father ?? "")}
          {line("Session:", session ? sessionLong(Number(session)) : "Every session")}
          {line("Group:", data.person.group ?? "")}
          {line("Class:", cls)}
        </div>
        <div className="exams-hist-photo" aria-hidden />
      </div>
      <div className="exams-fields" style={{ justifyContent: "space-between", margin: "1mm 0 1mm" }}>
        <span>
          <b>No. of Tests:</b> {counts.tests}
        </span>
        <span>
          <b>No. of Absents:</b> {counts.absent}
        </span>
        <span>
          <b>No. of Leaves:</b> {counts.leave}
        </span>
      </div>
      <table className="exams-hist" style={{ fontSize: "8.5pt" }}>
        <thead>
          <tr>
            <th className="c">Date</th>
            <th>Subject</th>
            <th>Exam</th>
            <th className="c">Obt. Marks</th>
            <th className="c">Total Marks</th>
            <th className="c">%age</th>
            <th className="c">Grade</th>
          </tr>
        </thead>
        <tbody>
          {papers.map((p) => (
            <tr key={p.id}>
              <td className="c">{formatDate(p.date)}</td>
              <td>{p.subject}</td>
              <td>{p.exam}</td>
              <td className="c">{sheetMark(p.mark)}</td>
              <td className="c">{p.max}</td>
              <td className="c">{p.percent === null ? "" : `${Math.round(p.percent)}%`}</td>
              <td className="c">{p.grade ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/** The old Monthly Test Summary: subjects as rows, each test's obtained, total and %, then the total. */
function TestSummaryDoc({ data, entries, session, wide }: { data: ExamsStudentHistory; entries: ExamsHistoryEntry[]; session: string; wide: boolean }) {
  const tests = [...entries].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const subjects: Array<{ id: string; name: string }> = [];
  for (const e of tests) for (const s of e.subjects) if (!subjects.some((x) => x.id === s.subjectId)) subjects.push({ id: s.subjectId, name: s.name });
  const cell = (e: ExamsHistoryEntry, id: string) => e.subjects.find((s) => s.subjectId === id);
  return (
    <article className={wide ? "exams-doc exams-doc-land" : "exams-doc exams-doc-a4"} aria-label="Test summary">
      <DocHead campus={data.person.campus} title="Monthly test summary" sub={tests.map((e) => e.exam).join(" · ")} />
      <PersonBlock
        person={data.person}
        session={session}
        extra={[
          ["Contact no.", data.person.guardianMobile ? formatMobile(data.person.guardianMobile) : "—"],
          ["Address", data.person.address ?? "—"],
        ]}
      />
      <table>
        <thead>
          <tr>
            <th rowSpan={2} className="n">
              Sr#
            </th>
            <th rowSpan={2}>Subject</th>
            {tests.map((e) => (
              <th key={e.examId} colSpan={3} className="c">
                {formatDate(e.startDate)}
                <br />
                <span style={{ fontWeight: 400 }}>{e.exam}</span>
              </th>
            ))}
            <th rowSpan={2} className="c">
              Total
            </th>
          </tr>
          <tr>
            {tests.flatMap((e) => [
              <th key={`${e.examId}-o`} className="c">
                Obtained
              </th>,
              <th key={`${e.examId}-t`} className="c">
                Total
              </th>,
              <th key={`${e.examId}-p`} className="c">
                %
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {subjects.map((s, i) => {
            let obt = 0;
            let max = 0;
            return (
              <tr key={s.id}>
                <td className="n">{i + 1}</td>
                <td>{s.name}</td>
                {tests.flatMap((e) => {
                  const x = cell(e, s.id);
                  if (x) {
                    obt += typeof x.mark === "number" ? x.mark : 0;
                    max += x.max;
                  }
                  return [
                    <td key={`${e.examId}-o`} className={x?.mark === "A" ? "c fail" : "c"}>
                      {x ? sheetMark(x.mark) : ""}
                    </td>,
                    <td key={`${e.examId}-t`} className="c">
                      {x ? x.max : ""}
                    </td>,
                    <td key={`${e.examId}-p`} className="c">
                      {x && x.percent != null ? formatPercent(x.percent) : ""}
                    </td>,
                  ];
                })}
                <td className="c">{max ? `${obt} / ${max}` : ""}</td>
              </tr>
            );
          })}
          <tr>
            <th colSpan={2}>Total</th>
            {tests.flatMap((e) => [
              <th key={`${e.examId}-o`} className="c">
                {e.obtained}
              </th>,
              <th key={`${e.examId}-t`} className="c">
                {e.max}
              </th>,
              <th key={`${e.examId}-p`} className="c">
                {e.percent === null ? "—" : formatPercent(e.percent)}
              </th>,
            ])}
            <th className="c">
              {tests.reduce((a, e) => a + e.obtained, 0)} / {tests.reduce((a, e) => a + e.max, 0)}
            </th>
          </tr>
        </tbody>
      </table>
      <p className="exams-doc-key">A = absent, L = leave. Declared results only. Printed {printedOn()}.</p>
      <div className="exams-doc-signs" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div>Class in-charge</div>
        <div>Principal</div>
      </div>
    </article>
  );
}
