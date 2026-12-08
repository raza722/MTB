import { EXAMS_CATEGORY_LABEL, examsGroupShort, examsOfGender, examsQueries, type CampusCode, type ExamsCombined, type ExamsCombinedMode, type ExamsCombinedRow, type ExamsGender, type ExamsMark } from "@mtb/api";
import { formatDate, formatPercent, formatSession, pakistanToday } from "@mtb/domain";
import { Banner, Button, Checkbox, DataTable, EmptyState, Icon, Input, Panel, Segmented, Select, Skeleton, StatusBadge, type Column } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { z } from "zod";
import { campusLabel } from "../../app/shell/campus";
import { PageHeader } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { classWord, DocHead, Fields, pctText, PositionTable, sessionLong, spacedDate, splitSection } from "./print/docs";
import { PrintSheet, printNow } from "./print/PrintSheet";
import { ExamsNav, ExamsScreen, LoadError, ordinal, PrintBar, ResultBadge } from "./shared";

const weightsSchema = z
  .array(z.object({ examId: z.string(), weight: z.number().int("Use whole numbers.").min(1, "At least 1%.") }))
  .min(1, "Tick at least one exam.")
  .refine((list) => list.reduce((a, p) => a + p.weight, 0) === 100, { message: "The weights must add up to 100%." });

type PrintDoc = "sheet" | "cards" | "positions" | "failed";

const PRINT_DOCS: Array<{ value: PrintDoc; label: string }> = [
  { value: "sheet", label: "Class sheet" },
  { value: "cards", label: "Result cards" },
  { value: "positions", label: "Positions" },
  { value: "failed", label: "Failed list" },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;

/**
 * Combined (cumulative) results: two or more exams of one class weighted into one result, e.g. Mid Term 40% + Final
 * Term 60%, or a month's tests averaged. Change request 03-Dec-2026 (Module 06): the class first, then a section; its
 * exams and its tests listed apart (tests by month); the class's exams ticked to start with, not every test.
 */
export function CombinedPage() {
  const ctx = useCtx();
  const options = useQuery(examsQueries.combinable(ctx));
  const [classKey, setClassKey] = useState("");
  const [chosen, setPicked] = useState<Record<string, string> | null>(null);
  const [applied, setApplied] = useState<Array<{ examId: string; weight: number }>>([]);
  const [mode, setMode] = useState<ExamsCombinedMode>("WEIGHTED");
  const [includeLast, setIncludeLast] = useState(false);
  const [appliedOpts, setAppliedOpts] = useState<{ mode: ExamsCombinedMode; includeLast: boolean }>({ mode: "WEIGHTED", includeLast: false });
  const [tried, setTried] = useState(false);
  const [section, setSection] = useState("ALL");
  const [genderPick, setGender] = useState("");
  const [show, setShow] = useState<"ALL" | "FAILED">("ALL");
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null);
  const [cardStudent, setCardStudent] = useState("");
  const [top, setTop] = useState(3);
  const combined = useQuery(examsQueries.combined(ctx, applied, appliedOpts));
  const monthHelpId = useId();

  const groups = options.data ?? [];
  const group = groups.find((g) => g.classShort === classKey) ?? groups[0];
  // Module 06: a section narrows the list to the exams and tests it sits (a class test is one section's)
  const [sectionPick, setSectionPick] = useState("ALL");
  const classSections = group?.sections ?? [];
  const examsShown = (group?.exams ?? []).filter((e) => sectionPick === "ALL" || !e.sections?.length || e.sections.includes(sectionPick));
  const termExams = examsShown.filter((e) => e.category !== "TEST");
  const testExams = examsShown.filter((e) => e.category === "TEST");
  // Until the user changes anything, the class's exams (not its tests or board results) are ticked with equal weights.
  const picked = chosen ?? evenWeights(termExams.filter((e) => e.category !== "BOARD").map((e) => e.id));
  const chooseClass = (key: string) => {
    setClassKey(key);
    setSectionPick("ALL");
    setPicked(null);
    setApplied([]);
    setSection("ALL");
    setPrintDoc(null);
  };
  const chooseSection = (cs: string) => {
    setSectionPick(cs);
    setPicked(null);
    setApplied([]);
    setPrintDoc(null);
  };
  const parts = Object.entries(picked).map(([examId, w]) => ({ examId, weight: Number(w) }));
  const check = weightsSchema.safeParse(parts);
  const sum = parts.reduce((a, p) => a + (Number.isFinite(p.weight) ? p.weight : 0), 0);
  // Month quick-pick: that month's tests (the old monthly class-test report).
  const testMonths = [...new Set(testExams.map((e) => e.startDate.slice(0, 7)))].sort();
  const testsOf = (m: string) => testExams.filter((e) => e.startDate.startsWith(m));
  const pickMonth = (m: string) => {
    if (!m) return;
    setPicked(evenWeights(testsOf(m).map((e) => e.id)));
  };
  const pickedMonth = testMonths.find((m) => {
    const ids = testsOf(m).map((e) => e.id);
    return ids.length > 0 && ids.length === Object.keys(picked).length && ids.every((id) => id in picked);
  });
  const tick = (id: string, on: boolean) => setPicked(evenWeights(on ? [...Object.keys(picked), id] : Object.keys(picked).filter((x) => x !== id)));
  const tickMany = (ids: string[], on: boolean) => setPicked(evenWeights(on ? [...new Set([...Object.keys(picked), ...ids])] : Object.keys(picked).filter((x) => !ids.includes(x))));
  const examRow = (e: (typeof examsShown)[number]) => {
    const on = e.id in picked;
    return (
      <li key={e.id} className="exm-pickrow">
        <Checkbox
          label={
            <span className="grid">
              <span className="font-medium">{e.name}</span>
              <span className="text-small text-ink-muted">
                {e.typeName ?? EXAMS_CATEGORY_LABEL[e.category]} · {formatDate(e.startDate)} · {e.totalMax} marks
                {sectionPick === "ALL" && e.sections && e.sections.length === 1 ? ` · ${e.sections[0]}` : ""}
              </span>
            </span>
          }
          checked={on}
          onChange={(ev) => tick(e.id, ev.target.checked)}
        />
        <span className="flex-1" />
        {e.status === "DECLARED" ? <StatusBadge status="declared" icon="lock" /> : <StatusBadge status="draft" />}
        {mode === "WEIGHTED" && (
          <div className="w-28">
            <Input aria-label={`${e.name} weight`} value={picked[e.id] ?? ""} disabled={!on} suffix="%" inputMode="numeric" amount onChange={(ev) => setPicked({ ...picked, [e.id]: ev.target.value.replace(/\D/g, "") })} />
          </div>
        )}
      </li>
    );
  };

  const data = combined.data;
  const hasGender = Boolean(data?.rows.some((r) => r.gender));
  const gender: ExamsGender | undefined = hasGender && (genderPick === "M" || genderPick === "F") ? genderPick : undefined;
  const sectionsOf = data ? [...new Set(data.rows.map((r) => r.classSection))].sort() : [];
  const visible = (data?.rows ?? []).filter((r) => (section === "ALL" || r.classSection === section) && examsOfGender(gender)(r) && (show === "ALL" || r.result === "FAIL"));
  // "All campuses" heads the printout with the school name alone, not Khalid Campus (audit, 07-Dec-2026)
  const campus: CampusCode | "ALL" = ctx.campus;

  return (
    <ExamsScreen>
      <PageHeader title="Combined results" />
      <ExamsNav />
      {options.isError && <LoadError what="Exams" error={options.error} onRetry={() => void options.refetch()} />}
      <Panel
        id="combined-pick"
        title="Exams to combine"
        description="1. Choose the class, then a section if you want one. 2. Tick the exams and tests to add up. 3. Weighted (each exam's share adds up to 100%) or the average of the tests each student has. A fail in any part is a fail overall; drafts show as provisional."
        rise={0}
        flush
      >
        {options.isLoading ? (
          <div className="px-5 pb-5">
            <Skeleton height={160} />
          </div>
        ) : groups.length === 0 ? (
          <EmptyState icon="layers" title={`No exams for ${campusLabel(ctx.campus)} in ${formatSession(ctx.session)}`} description="Combined results appear once a class has exams." />
        ) : (
          // Three numbered steps of one style (07-Dec-2026): 1 Class, 2 Exams and tests (exams, then tests by month),
          // 3 How to add them up; each ruled off across the panel, then the weights and the button in the panel's footer
          // (Combined results board).
          <div className="grid">
            <section className="exm-sec" aria-labelledby="combined-step-1">
              <Step n={1} id="combined-step-1">
                Class
              </Step>
              <div className="grid items-start gap-4 sm:max-w-[616px] sm:grid-cols-2">
                <Select
                  label="Class"
                  value={group?.classShort ?? ""}
                  onChange={(e) => chooseClass(e.target.value)}
                  options={groups.map((g) => {
                    const t = g.exams.filter((e) => e.category === "TEST").length;
                    const x = g.exams.length - t;
                    return { value: g.classShort, label: `${g.className} · ${x} ${x === 1 ? "exam" : "exams"} · ${t} ${t === 1 ? "test" : "tests"}` };
                  })}
                />
                {classSections.length > 1 && (
                  <Select label="Section" value={sectionPick} onChange={(e) => chooseSection(e.target.value)} options={[{ value: "ALL", label: "Whole class" }, ...classSections.map((s) => ({ value: s, label: s }))]} />
                )}
              </div>
            </section>
            <section className="exm-sec" aria-labelledby="combined-step-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Step n={2} id="combined-step-2">
                  Exams and tests
                </Step>
                <Button size="sm" onClick={() => setPicked({})} disabled={Object.keys(picked).length === 0}>
                  Untick all
                </Button>
              </div>
              <fieldset className="m-0 grid gap-2 border-0 p-0">
                <legend className="mtb-label mb-2">
                  Exams <span className="font-normal normal-case tracking-normal">({termExams.length})</span>
                </legend>
                {termExams.length ? <ul className="m-0 grid list-none gap-2 p-0">{termExams.map(examRow)}</ul> : <p className="m-0 text-small text-ink-muted">No exam of {group?.className ?? "this class"} yet this session.</p>}
              </fieldset>
              <fieldset className="m-0 grid gap-2 border-0 p-0">
                <legend className="mtb-label mb-2">
                  Tests <span className="font-normal normal-case tracking-normal">({testExams.length}{sectionPick === "ALL" ? "" : ` of ${sectionPick}`})</span>
                </legend>
                {testExams.length === 0 ? (
                  <p className="m-0 text-small text-ink-muted">No test {sectionPick === "ALL" ? `of ${group?.className ?? "this class"}` : `of ${sectionPick}`} yet this session.</p>
                ) : (
                  <>
                    {/* the button sits on the select's row, level with its box; the select's help goes under the row */}
                    <div className="grid gap-1.5">
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="w-full sm:w-72">
                          <Select
                            label="Tick one month's tests"
                            value={pickedMonth ?? ""}
                            onChange={(e) => pickMonth(e.target.value)}
                            aria-describedby={monthHelpId}
                            options={[{ value: "", label: "Choose a month" }, ...testMonths.map((m) => ({ value: m, label: `${monthLabel(m)} · ${testsOf(m).length} tests` }))]}
                          />
                        </div>
                        <Button onClick={() => tickMany(testExams.map((e) => e.id), true)}>Tick every test</Button>
                      </div>
                      <p id={monthHelpId} className="mtb-help m-0">
                        Only that month's tests stay ticked.
                      </p>
                    </div>
                    <div className="grid gap-2">
                      {testMonths.map((m) => {
                        const list = testsOf(m);
                        const on = list.filter((e) => e.id in picked).length;
                        return (
                          <details key={m} className="exm-month" open={on > 0 && on < list.length}>
                            <summary>
                              <Icon name="chevronRight" size={16} />
                              <span className="font-medium">{monthLabel(m)}</span>
                              <span className="text-small text-ink-muted">
                                · {list.length} {list.length === 1 ? "test" : "tests"} · {on} ticked
                              </span>
                            </summary>
                            <div className="exm-month-body">
                              <Checkbox label={<span className="text-small">Every test of {monthLabel(m)}</span>} checked={on === list.length} indeterminate={on > 0 && on < list.length} onChange={(ev) => tickMany(list.map((e) => e.id), ev.target.checked)} />
                              <ul className="m-0 grid list-none gap-2 p-0">{list.map(examRow)}</ul>
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  </>
                )}
              </fieldset>
            </section>
            <section className="exm-sec" aria-labelledby="combined-step-3">
              <Step n={3} id="combined-step-3">
                How to add them up
              </Step>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <Segmented
                  aria-label="How to combine"
                  value={mode}
                  onChange={(v) => {
                    const next = v === "AVERAGE" ? "AVERAGE" : "WEIGHTED";
                    setMode(next);
                    if (next === "AVERAGE") setPicked(evenWeights(Object.keys(picked)));
                  }}
                  options={[
                    { value: "WEIGHTED", label: "Weighted" },
                    { value: "AVERAGE", label: "Average of the tests each student has" },
                  ]}
                />
                <Checkbox label="Add last session's final result (not counted)" checked={includeLast} onChange={(e) => setIncludeLast(e.target.checked)} />
              </div>
            </section>
            <div className="exm-panel-foot">
              <span className={sum === 100 ? "text-small text-ink-muted" : "text-small font-medium text-danger-ink"} aria-live="polite">
                {mode === "AVERAGE" ? "Each student's tests count equally; a missing test is left out instead of making the result incomplete." : `Weights add up to ${sum}%${sum === 100 ? "" : " — they must add up to 100%."}`}
              </span>
              <Button
                variant="primary"
                icon="layers"
                onClick={() => {
                  setTried(true);
                  if (check.success) {
                    setApplied(parts);
                    setAppliedOpts({ mode, includeLast });
                    if (sectionPick !== "ALL") setSection(sectionPick);
                  }
                }}
              >
                Show combined result
              </Button>
              {tried && !check.success && (
                <Banner tone="danger" className="basis-full">
                  {check.error.issues[0]?.message}
                </Banner>
              )}
            </div>
          </div>
        )}
      </Panel>

      {applied.length > 0 && (
        <Panel
          id="combined-result"
          title="Combined result"
          description={
            data
              ? `${data.parts.map((p) => (data.mode === "AVERAGE" ? p.name : `${p.name} ${p.weight}%`)).join(data.mode === "AVERAGE" ? ", " : " + ")}${data.mode === "AVERAGE" ? " · average of the tests each student has" : ""} · ${visible.length} ${visible.length === 1 ? "student" : "students"}${data.lastExam ? ` · last exam: ${data.lastExam.name}` : data.lastExam === null ? " · no final result last session" : ""}`
              : "Working it out…"
          }
          rise={1}
          flush
          actions={
            data && (
              <Button size="sm" icon="printer" onClick={() => setPrintDoc((p) => (p ? null : show === "FAILED" ? "failed" : "sheet"))}>
                {printDoc ? "Hide print preview" : "Print"}
              </Button>
            )
          }
        >
          {combined.isError ? (
            <div className="px-5 pb-5">
              <LoadError what="The combined result" error={combined.error} onRetry={() => void combined.refetch()} />
            </div>
          ) : (
            <CombinedTable
              data={data}
              rows={visible}
              loading={combined.isLoading}
              section={section}
              failedOnly={show === "FAILED"}
              toolbar={
                // section, boys or girls, and everyone or the failed only, in a row under the head (board, 07-Dec-2026)
                data && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                    {sectionsOf.length > 1 && <Segmented aria-label="Section" value={section} onChange={setSection} options={[{ value: "ALL", label: "Whole class" }, ...sectionsOf.map((s) => ({ value: s, label: s }))]} />}
                    {hasGender && (
                      <Segmented
                        aria-label="Boys or girls"
                        value={gender ?? ""}
                        onChange={setGender}
                        options={[
                          { value: "", label: "Boys and girls" },
                          { value: "M", label: "Boys" },
                          { value: "F", label: "Girls" },
                        ]}
                      />
                    )}
                    <Segmented aria-label="Show" value={show} onChange={(v) => setShow(v === "FAILED" ? "FAILED" : "ALL")} options={[{ value: "ALL", label: "Everyone" }, { value: "FAILED", label: "Failed only" }]} />
                  </div>
                )
              }
            />
          )}
        </Panel>
      )}
      {printDoc && data && (
        // the preview bar of the boards: what is shown, the choice of document, Close preview and Print (07-Dec-2026)
        <div className="grid gap-4">
          <PrintBar
            description={`${PRINT_DOCS.find((d) => d.value === printDoc)?.label ?? "Class sheet"} · ${printDoc === "sheet" ? "A4 landscape" : "A4 portrait"} · ${visible.length} ${visible.length === 1 ? "student" : "students"}${printDoc === "cards" ? ". Cards print one A4 page per student." : ""}`}
            onPrint={printNow}
            onClose={() => setPrintDoc(null)}
            controls={
              <>
                <Segmented aria-label="Document" value={printDoc} onChange={(v) => setPrintDoc(PRINT_DOCS.find((d) => d.value === v)?.value ?? "sheet")} options={PRINT_DOCS} />
                {printDoc === "cards" && (
                  <div className="w-full sm:w-72">
                    <Select
                      aria-label="Student"
                      value={visible.some((r) => r.id === cardStudent) ? cardStudent : ""}
                      onChange={(e) => setCardStudent(e.target.value)}
                      options={[{ value: "", label: `Everyone shown (${visible.length} cards)` }, ...visible.map((r) => ({ value: r.id, label: `${r.classSection} · ${r.rollNo ? `${r.rollNo}. ` : ""}${r.name} · ${r.id}` }))]}
                    />
                  </div>
                )}
                {printDoc === "positions" && (
                  <Segmented
                    aria-label="How many in each section"
                    value={String(top)}
                    onChange={(v) => setTop(Number(v))}
                    options={[
                      { value: "3", label: "Top 3" },
                      { value: "5", label: "Top 5" },
                      { value: "10", label: "Top 10" },
                    ]}
                  />
                )}
              </>
            }
          />
          <PrintSheet paper={printDoc === "sheet" ? "A4L" : "A4"} footer={printDoc !== "cards" || data.parts.every((p) => p.category === "TEST")} label="Combined result preview">
            {printDoc === "sheet" && <CombinedDoc data={data} rows={visible} section={section} gender={gender} failedOnly={show === "FAILED"} campus={campus} session={ctx.session} />}
            {printDoc === "cards" &&
              (cardStudent && visible.some((r) => r.id === cardStudent) ? visible.filter((r) => r.id === cardStudent) : visible).map((r) => (
                <CombinedCard key={r.id} data={data} row={r} strength={data.rows.filter((x) => x.classSection === r.classSection).length} campus={campus} session={ctx.session} />
              ))}
            {printDoc === "positions" && <CombinedPositions data={data} rows={visible.filter((r) => r.percent !== null)} top={top} gender={gender} campus={campus} session={ctx.session} />}
            {printDoc === "failed" && <CombinedFailed data={data} rows={visible.filter((r) => r.result === "FAIL")} gender={gender} campus={campus} session={ctx.session} />}
          </PrintSheet>
        </div>
      )}
    </ExamsScreen>
  );
}

/** A numbered step of the "Exams to combine" form: one style for all three (07-Dec-2026). */
function Step({ n, id, children }: { n: number; id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="exams-step">
      <span className="exams-step-n">{n}</span>
      {children}
    </h3>
  );
}

function evenWeights(ids: string[]): Record<string, string> {
  if (!ids.length) return {};
  const base = Math.floor(100 / ids.length);
  return Object.fromEntries(ids.map((id, i) => [id, String(i === ids.length - 1 ? 100 - base * (ids.length - 1) : base)]));
}

const marksText = (r: ExamsCombinedRow) => (r.max ? `${r.obtained ?? 0}/${r.max}` : "—");
const partsTitle = (data: ExamsCombined) => data.parts.map((p) => (data.mode === "AVERAGE" ? p.name : `${p.name} ${p.weight}%`)).join(data.mode === "AVERAGE" ? ", " : " + ");
const genderWord = (g: ExamsGender | undefined) => (g === "M" ? "Boys" : g === "F" ? "Girls" : "");

function CombinedTable({ data, rows: given, loading, section, failedOnly, toolbar }: { data: ExamsCombined | undefined; rows: ExamsCombinedRow[]; loading: boolean; section: string; failedOnly: boolean; toolbar?: ReactNode }) {
  const rows = [...given].sort((a, b) => ((section === "ALL" ? a.classPosition : a.position) ?? 999) - ((section === "ALL" ? b.classPosition : b.position) ?? 999) || a.name.localeCompare(b.name));
  const withLast = Boolean(data?.rows.some((r) => r.lastPercent !== undefined));
  const columns: Array<Column<ExamsCombinedRow>> = [
    {
      key: "name",
      header: "Student",
      // The name takes the table's spare width, so the figures stay together under their headings on the right
      // instead of one part column stretching across the page (07-Dec-2026).
      minWidth: 220,
      // one line a student, as on the board: the name, then the G.R. number, section and group
      render: (r) => (
        <span className="exm-clip" title={`${r.name} · ${r.id} · ${r.classSection}${r.group ? ` · ${examsGroupShort(r.group)}` : ""}`}>
          <span className="font-medium">{r.name}</span>{" "}
          <span className="mtb-cell-secondary">
            <span className="mtb-mono">{r.id}</span> · {r.classSection}
            {r.group ? ` · ${examsGroupShort(r.group)}` : ""}
          </span>
        </span>
      ),
    },
    ...(withLast ? [{ key: "last", header: "Last exam %", align: "right" as const, width: 110, render: (r: ExamsCombinedRow) => (r.lastPercent == null ? <span className="text-small text-ink-muted">None</span> : <span className="mtb-num">{formatPercent(r.lastPercent)}</span>) }] : []),
    ...(data?.parts ?? []).map<Column<ExamsCombinedRow>>((p) => ({
      key: p.id,
      header: (
        <span>
          {p.name} {data?.mode === "AVERAGE" ? null : <span className="normal-case">· {p.weight}%</span>}
        </span>
      ),
      align: "right",
      width: 140,
      render: (r) => (r.parts[p.id] ? <span className="mtb-num">{formatPercent(r.parts[p.id]!.percent)}</span> : <span className="text-small text-ink-muted">No result</span>),
    })),
    { key: "marks", header: "Marks", align: "right", width: 110, render: (r) => <span className="mtb-num">{marksText(r)}</span> },
    { key: "pct", header: data?.mode === "AVERAGE" ? "Average %" : "Combined %", align: "right", width: 110, render: (r) => (r.percent === null ? "—" : <span className="mtb-num font-semibold">{formatPercent(r.percent)}</span>) },
    { key: "grade", header: "Grade", width: 70, render: (r) => r.grade ?? "—" },
    { key: "pos", header: section === "ALL" ? "Class pos." : "Section pos.", align: "right", width: 96, render: (r) => (section === "ALL" ? r.classPosition : r.position) ?? "—" },
    { key: "result", header: "Result", width: 100, render: (r) => <ResultBadge result={r.result} /> },
  ];
  return (
    <DataTable
      caption="Combined result"
      columns={columns}
      rows={rows}
      loading={loading}
      density="dense"
      maxHeight={560}
      // the table's own search stays for a long list, under the switches
      searchable={given.length > 10}
      toolbar={toolbar || undefined}
      empty={failedOnly ? <EmptyState icon="checkCircle" title="No one failed" description="Every student shown passed the combined result." /> : <EmptyState icon="layers" title="No students" description="These exams have no students in common." />}
    />
  );
}

function CombinedDoc({ data, rows: given, section, gender, failedOnly, campus, session }: { data: ExamsCombined; rows: ExamsCombinedRow[]; section: string; gender: ExamsGender | undefined; failedOnly: boolean; campus: CampusCode | "ALL"; session: number }) {
  const rows = [...given].sort((a, b) => a.classSection.localeCompare(b.classSection) || a.rollNo - b.rollNo);
  const withLast = data.rows.some((r) => r.lastPercent !== undefined);
  const grouped = rows.some((r) => r.group);
  return (
    <article className="exams-doc exams-doc-land" aria-label="Combined result sheet">
      <DocHead
        campus={campus}
        title={failedOnly ? "Combined result: failed students" : "Combined result"}
        sub={[partsTitle(data), section === "ALL" ? "" : section, genderWord(gender), `Session ${formatSession(session)}`, `Total students ${rows.length}`].filter(Boolean).join(" · ")}
      />
      <table>
        <thead>
          <tr>
            <th>Sec.</th>
            <th className="n">Roll</th>
            <th>G.R. No.</th>
            <th>Student</th>
            <th>Father's name</th>
            {grouped && <th>Grp</th>}
            {withLast && <th className="n">Last exam %</th>}
            {data.parts.map((p) => (
              <th key={p.id} className="n">
                {p.name}
                {data.mode === "AVERAGE" ? null : (
                  <>
                    <br />
                    <span style={{ fontWeight: 400 }}>{p.weight}%</span>
                  </>
                )}
              </th>
            ))}
            <th className="n">Marks</th>
            <th className="n">{data.mode === "AVERAGE" ? "Average %" : "Combined %"}</th>
            <th className="c">Grade</th>
            <th className="n">Pos.</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.classSection}</td>
              <td className="n">{r.rollNo}</td>
              <td className="mtb-mono">{r.id}</td>
              <td>{r.name}</td>
              <td>{r.father ?? ""}</td>
              {grouped && <td>{examsGroupShort(r.group)}</td>}
              {withLast && <td className="n">{r.lastPercent == null ? "" : r.lastPercent.toFixed(1)}</td>}
              {data.parts.map((p) => (
                <td key={p.id} className="n">
                  {r.parts[p.id] ? r.parts[p.id]!.percent.toFixed(1) : "—"}
                </td>
              ))}
              <td className="n">{marksText(r)}</td>
              <td className="n">{r.percent === null ? "—" : r.percent.toFixed(1)}</td>
              <td className="c">{r.grade ?? "—"}</td>
              <td className="n">{(section === "ALL" ? r.classPosition : r.position) ?? "—"}</td>
              <td className={r.result === "FAIL" ? "fail" : undefined}>{r.result === "PASS" ? "Pass" : r.result === "FAIL" ? "Fail" : "Incomplete"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {withLast && <p className="exams-doc-key">Last exam % is each student's final result last session{data.lastExam ? ` (${data.lastExam.name})` : ""}. It is not counted in the combined result.</p>}
      <div className="exams-doc-signs">
        <div>Prepared by</div>
        <div>Controller of examinations</div>
        <div>Principal</div>
      </div>
    </article>
  );
}

const markCell = (m: ExamsMark | undefined) => (m === null || m === undefined ? "" : String(m));

/**
 * One student's consolidated result sheet (terms) or class test report (tests), as the old system printed them: the
 * boxed "Consolidated Result Sheet" with each exam's and the cumulative Obtained / Max. per subject, then Total Marks,
 * Percentage, Grade, Position and Remarks, the class strength and two signature lines; or the "Class Test Report" with
 * Obt. Marks/Total and %age per test, the total and the no-signature note.
 */
function CombinedCard({ data, row, strength, campus, session }: { data: ExamsCombined; row: ExamsCombinedRow; strength: number; campus: CampusCode | "ALL"; session: number }) {
  const tests = data.parts.every((p) => p.category === "TEST");
  const subjects = (data.subjects ?? []).filter((s) => row.bySubject?.[s.id]);
  const months = [...new Set(data.parts.map((p) => p.startDate?.slice(0, 7)).filter((m): m is string => Boolean(m)))];
  const pct = (o: number, m: number) => (m ? pctText((o / m) * 100, tests ? 0 : 1) : "");
  const resultText = (r: string | undefined) => (r === "PASS" ? "Pass" : r === "SUPPLY" ? "Re-sit" : r === "FAIL" ? "Fail" : r === "WITHHELD" ? "Withheld" : "Incomplete");
  const { cls, sec } = splitSection(row.classSection);
  const partHead = (p: (typeof data.parts)[number]) => `${p.name}${data.mode === "AVERAGE" || data.parts.length === 1 ? "" : ` (${p.weight}%)`}`;
  const keys = [...data.parts.map((p) => p.id), "cum"];
  const provisional = data.parts.some((p) => p.status !== "DECLARED");

  if (tests)
    return (
      <article className="exams-doc exams-doc-a4" aria-label={`Class test report, ${row.name}`}>
        {provisional && <span className="exams-doc-mark">PROVISIONAL</span>}
        <DocHead campus={campus} title="Class Test Report" />
        <div className="exams-cons-info" style={{ gridTemplateColumns: "auto 1fr auto 1fr" }}>
          <b>Student&apos;s Name:</b>
          <span>{row.name}</span>
          <b>Gr.No:</b>
          <span>{row.id}</span>
          <b>Father&apos;s Name :</b>
          <span>{row.father ?? ""}</span>
          <b>Class/Section:</b>
          <span>{[cls, sec].filter(Boolean).join("/")}</span>
          <b>Month :</b>
          <span>{months.map(monthLabel).join(", ")}</span>
          <b>Session:</b>
          <span>{sessionLong(session)}</span>
        </div>
        <table style={{ width: "auto" }}>
          <thead>
            <tr>
              <th className="exams-nob" />
              {data.parts.map((p) => (
                <th key={p.id} colSpan={2} className="c">
                  {partHead(p)}
                </th>
              ))}
              <th colSpan={2} className="c">
                Cumulative Result
              </th>
            </tr>
            <tr>
              <th>Subject</th>
              {keys.flatMap((k) => [
                <th key={`${k}-o`} className="c" style={{ fontWeight: 400 }}>
                  Obt. Marks/Total
                </th>,
                <th key={`${k}-p`} className="c" style={{ fontWeight: 400 }}>
                  %age
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => {
              const b = row.bySubject![s.id]!;
              return (
                <tr key={s.id}>
                  <td style={{ minWidth: "34mm" }}>{s.name}</td>
                  {data.parts.flatMap((p) => {
                    const x = b.parts[p.id];
                    return [
                      <td key={`${p.id}-o`} className="c">
                        {x ? `${markCell(x.mark)}/${x.max}` : ""}
                      </td>,
                      <td key={`${p.id}-p`} className="c">
                        {x && x.mark !== null ? pct(typeof x.mark === "number" ? x.mark : 0, x.max) : ""}
                      </td>,
                    ];
                  })}
                  <td className="c">
                    {b.obtained}/{b.max}
                  </td>
                  <td className="c">{pct(b.obtained, b.max)}</td>
                </tr>
              );
            })}
            <tr>
              <th>Total Marks:</th>
              {data.parts.flatMap((p) => {
                const x = row.parts[p.id];
                return [
                  <td key={`${p.id}-o`} className="c">
                    {x ? `${x.obtained}/${x.max}` : ""}
                  </td>,
                  <td key={`${p.id}-p`} className="c">
                    {x ? pctText(x.percent) : ""}
                  </td>,
                ];
              })}
              <td className="c">{marksText(row)}</td>
              <td className="c">{pctText(row.percent)}</td>
            </tr>
          </tbody>
        </table>
        {data.mode !== "AVERAGE" && data.parts.length > 1 && <p className="exams-doc-key">The cumulative % is weighted: {partsTitle(data)}.</p>}
        <p className="m-0 mt-3" style={{ color: "#d00", fontFamily: "'Times New Roman', Times, serif", fontSize: "12pt" }}>
          <b>Note:</b> This is a system-generated report; no signature is required.
        </p>
      </article>
    );

  const summary = (label: string, part: (p: (typeof data.parts)[number]) => ReactNode, total: ReactNode) => (
    <tr>
      <th style={{ width: "34mm" }}>{label}</th>
      {data.parts.map((p) => (
        <td key={p.id} className="c" style={{ width: "34mm" }}>
          {part(p)}
        </td>
      ))}
      <td className="c" style={{ width: "34mm" }}>
        {total}
      </td>
    </tr>
  );
  return (
    <article className="exams-doc exams-doc-a4" aria-label={`Consolidated result sheet, ${row.name}`}>
      <div className="exams-cons">
        {provisional && <span className="exams-doc-mark">PROVISIONAL</span>}
        <DocHead campus={campus} title="Consolidated Result Sheet" serif titleUnderline />
        <div className="exams-cons-info">
          <span />
          <span />
          <b>Session:</b>
          <span>{sessionLong(session)}</span>
          <b>Date :</b>
          <span>{spacedDate(pakistanToday())}</span>
          <b>Student&apos;s Name:</b>
          <span>{row.name}</span>
          <b>Father&apos;s Name:</b>
          <span>{row.father ?? ""}</span>
          <b>Gr.No:</b>
          <span>{row.id}</span>
          <b>Class :</b>
          <span>{cls}</span>
          <b>Section:</b>
          <span>{sec}</span>
          <span />
          <span />
        </div>
        <table>
          <thead>
            <tr>
              <th style={{ width: "34mm" }}>Semester</th>
              {data.parts.map((p) => (
                <th key={p.id} colSpan={2} className="c">
                  {partHead(p)}
                </th>
              ))}
              <th colSpan={2} className="c">
                Cumulative Result
              </th>
            </tr>
            <tr>
              <th>Subject</th>
              {keys.flatMap((k) => [
                <th key={`${k}-o`} className="c" style={{ width: "16mm" }}>
                  Obtained
                </th>,
                <th key={`${k}-m`} className="c" style={{ width: "13mm" }}>
                  Max.
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => {
              const b = row.bySubject![s.id]!;
              return (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  {data.parts.flatMap((p) => {
                    const x = b.parts[p.id];
                    return [
                      <td key={`${p.id}-o`} className="c">
                        {x ? markCell(x.mark) : ""}
                      </td>,
                      <td key={`${p.id}-m`} className="c">
                        {x ? x.max : ""}
                      </td>,
                    ];
                  })}
                  <td className="c">{b.obtained}</td>
                  <td className="c">{b.max}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="exams-cons-sum">
          <table>
            <tbody>
              {summary("Total Marks:", (p) => (row.parts[p.id] ? `${row.parts[p.id]!.obtained}/${row.parts[p.id]!.max}` : ""), marksText(row))}
              {summary("Percentage:", (p) => (row.parts[p.id] ? pctText(row.parts[p.id]!.percent) : ""), pctText(row.percent))}
              {summary("Grade:", (p) => row.parts[p.id]?.grade ?? "", row.grade ?? "")}
              {summary("Position:", (p) => (row.parts[p.id]?.position && row.parts[p.id]?.result === "PASS" ? ordinal(row.parts[p.id]!.position!) : ""), row.position && row.result === "PASS" ? ordinal(row.position) : "")}
              {summary("Remarks", (p) => (row.parts[p.id] ? resultText(row.parts[p.id]!.result) : "No result"), row.result === "PASS" ? "Pass" : row.result === "FAIL" ? "Fail" : "Incomplete")}
            </tbody>
          </table>
        </div>
        <table>
          <tbody>
            <tr>
              <th className="n" style={{ width: "34mm" }}>
                Class Strength:
              </th>
              <td className="c" style={{ width: "34mm" }}>
                {strength}
              </td>
              {row.lastPercent != null && (
                <>
                  <th className="n">Last session&apos;s final:</th>
                  <td className="c">{pctText(row.lastPercent)}</td>
                </>
              )}
            </tr>
          </tbody>
        </table>
        {data.mode === "AVERAGE" ? <p className="exams-doc-key">The cumulative % is the average of the exams the student has.</p> : data.parts.length > 1 ? <p className="exams-doc-key">The cumulative % is weighted: {partsTitle(data)}.</p> : null}
        <div className="exams-cons-signs">
          <span>
            Controller/Superintendent Exams: <i />
          </span>
          <span>
            Principal: <i />
          </span>
        </div>
      </div>
    </article>
  );
}

/** Top N combined positions of each section, under section headings (the old consolidated position table). */
function CombinedPositions({ data, rows, top, gender, campus, session }: { data: ExamsCombined; rows: ExamsCombinedRow[]; top: number; gender: ExamsGender | undefined; campus: CampusCode | "ALL"; session: number }) {
  const sections = [...new Set(rows.map((r) => r.classSection))].sort();
  // Positions 1 to N of each section (equal percentages share a position), like the old table.
  const cut = (list: ExamsCombinedRow[]) => [...list].filter((r) => r.position !== null && r.position <= top).sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.name.localeCompare(b.name));
  const word = top === 3 ? "Three" : top === 5 ? "Five" : top === 10 ? "Ten" : String(top);
  return (
    <article className="exams-doc exams-doc-a4" aria-label="Combined positions">
      <DocHead campus={campus} title={`Top ${word} Consolidated Positions (Section-Wise)`} underline />
      <PositionTable
        fields={[["Session", <b key="s">{sessionLong(session)}</b>], ["Class", <b key="c">{classWord(data.classShort)}</b>], gender && ["Gender", <b key="g">{genderWord(gender)}</b>]]}
        blocks={sections.map((cs) => ({
          section: splitSection(cs).sec || cs,
          rows: cut(rows.filter((r) => r.classSection === cs)).map((r) => ({ id: r.id, name: r.name, group: r.group ? examsGroupShort(r.group) : undefined, obtained: r.obtained ?? null, max: r.max ?? 0, percent: r.percent, position: r.position })),
        }))}
      />
      {sections.length === 0 && <p>No complete results.</p>}
      <p className="exams-doc-key">{partsTitle(data)}. Marks are the totals of every exam.</p>
    </article>
  );
}

/** Students who failed the combined result, by section (the old "Comulative Failed Students" list). */
function CombinedFailed({ data, rows, gender, campus, session }: { data: ExamsCombined; rows: ExamsCombinedRow[]; gender: ExamsGender | undefined; campus: CampusCode | "ALL"; session: number }) {
  const sections = [...new Set(rows.map((r) => r.classSection))].sort();
  const grouped = rows.some((r) => r.group);
  return (
    <>
      {(sections.length ? sections : [""]).map((cs) => (
        <article key={cs || "none"} className="exams-doc exams-doc-a4" aria-label="Cumulative failed students">
          <DocHead campus={campus} title="Cumulative Failed Students" />
          <Fields items={[["Class", classWord(data.classShort)], ["Exam", "Cumulative Exam"], ["Session", sessionLong(session)]]} style={{ justifyContent: "space-between" }} />
          <Fields items={[cs && ["Section", splitSection(cs).sec || cs], gender && ["Gender", genderWord(gender)]]} />
          {rows.length === 0 ? (
            <p>No student failed the combined result.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th className="c">Sr.#</th>
                  <th className="c">GRNo.</th>
                  <th>Student Name</th>
                  {grouped && <th className="c">Group</th>}
                  <th className="c">Obt.</th>
                  <th className="c">Total</th>
                  <th className="c">%age</th>
                  <th className="c">Grade</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter((r) => r.classSection === cs)
                  .sort((a, b) => a.rollNo - b.rollNo || a.name.localeCompare(b.name))
                  .map((r, i) => (
                    <tr key={r.id}>
                      <td className="c">{i + 1}</td>
                      <td className="c">{r.id}</td>
                      <td>{r.name}</td>
                      {grouped && <td className="c">{examsGroupShort(r.group)}</td>}
                      <td className="c">{r.max ? (r.obtained ?? 0) : ""}</td>
                      <td className="c">{r.max ? r.max : ""}</td>
                      <td className="c">{pctText(r.percent ?? 0)}</td>
                      <td className="c">{r.grade ?? ""}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
          <p className="exams-doc-key">{partsTitle(data)}. A fail in any exam, or a combined % below the pass mark, is a fail overall.</p>
        </article>
      ))}
    </>
  );
}
