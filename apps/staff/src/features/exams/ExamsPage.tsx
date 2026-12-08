import { EXAMS_CATEGORY_LABEL, examsQueries, metaQueries, type ExamsListQuery, type ExamsListStatus, type ExamSummary } from "@mtb/api";
import { formatCount, formatDate, formatSession } from "@mtb/domain";
import { AnimatedNumber, Banner, Button, buttonClassName, DataTable, EmptyState, Icon, Input, Pagination, Panel, Segmented, Select, StatCard, type Column } from "@mtb/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useState, type CSSProperties } from "react";
import { useDebouncedValue } from "../../app/debounce";
import { campusLabel } from "../../app/shell/campus";
import { PageHeader } from "../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { cycleDays } from "./CalendarPage";
import { ExamsNav, ExamsScreen, ExamStatus, examTitle, LoadError } from "./shared";

type CategoryFilter = NonNullable<ExamsListQuery["category"]>;

/**
 * Change request 03-Dec-2026 (Module 06): term exams (and board results) are "Exams", regular evaluations are "Tests",
 * as in the old software.
 */
const CATEGORY_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "EXAMS", label: "Exams" },
  { value: "TEST", label: "Tests" },
  { value: "BOARD", label: "Board" },
  { value: "ENTRANCE", label: "Entrance" },
];

type StatusFilter = ExamsListStatus;

/**
 * Rows per page. A campus session can hold thousands of exams (Khalid Campus: about 6,900 class tests a session), so the
 * server filters and pages the list (contract change C9) and sends the counts and the to-do list with every page.
 */
const PAGE = 50;

/** Exams of the session: what needs doing first, then every exam with its progress. */
export function ExamsPage() {
  const ctx = useCtx();
  const navigate = useNavigate();
  const canManage = useCan("exams.manage");
  const readOnly = useReadOnly();
  const [category, setCategory] = useState<CategoryFilter>("ALL");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  // Module 06: class first, then section; an exam calendar entry from Exams › Calendar (?cycle=)
  const search = useSearch({ strict: false }) as { cycle?: string };
  const [classShort, setClassShort] = useState("");
  const [section, setSection] = useState("");
  const classes = useQuery(metaQueries.classes(ctx.campus));
  const calendar = useQuery({ ...examsQueries.calendar(ctx), enabled: Boolean(search.cycle) });
  const cycle = search.cycle ? calendar.data?.cycles.find((c) => c.id === search.cycle) : undefined;
  const sections = classes.data?.find((c) => c.short === classShort)?.sections ?? [];
  const q = useDebouncedValue(query.trim());
  const exams = useQuery({
    ...examsQueries.list(ctx, { q, category, status, page, pageSize: PAGE, class: classShort, section, ...(search.cycle ? { cycle: search.cycle } : {}) }),
    placeholderData: keepPreviousData,
  });
  const filtered = Boolean(q || category !== "ALL" || status !== "ALL" || classShort || search.cycle);

  const open = (id: string) => void navigate({ to: "/exams/$examId", params: { examId: id } });

  const data = exams.data;
  const counts = data?.counts;
  const pageRows = data?.items ?? [];
  const total = data?.total ?? 0;
  const shownPage = data?.page ?? page;
  const todo = (data?.todo ?? []).map((e) =>
    e.reopen?.status === "PENDING"
      ? { e, icon: "unlock" as const, tone: "warning", text: `Reopen requested by ${e.reopen.requestedBy}`, cta: "Review" }
      : e.missingMarks === 0
        ? { e, icon: "lock" as const, tone: "success", text: "Every mark is in — ready to declare", cta: "Open" }
        : { e, icon: "alertCircle" as const, tone: "warning", text: `${formatCount(e.missingMarks)} ${e.missingMarks === 1 ? "mark" : "marks"} missing · ${e.papersDone} of ${e.papersTotal} papers submitted`, cta: "Progress" },
  );

  const columns: Array<Column<ExamSummary>> = [
    {
      key: "name",
      header: "Exam",
      render: (e) => (
        <span className="grid">
          <span className="font-semibold">{examTitle(e)}</span>
          <span className="mtb-cell-secondary">
            {e.typeName ?? EXAMS_CATEGORY_LABEL[e.category]} · <span className="mtb-num">{formatDate(e.startDate)}</span>
            {e.endDate && e.endDate !== e.startDate ? (
              <>
                {" "}
                to <span className="mtb-num">{formatDate(e.endDate)}</span>
              </>
            ) : null}
            {ctx.campus === "ALL" ? ` · ${campusLabel(e.campus)}` : ""}
          </span>
        </span>
      ),
    },
    {
      key: "classes",
      header: "Sections",
      width: 150,
      // up to three sections by name; more than that, the first two and how many others (all of them on hover)
      render: (e) => (
        <span className="exm-clip" title={e.classes.join(", ")}>
          {e.classes.length > 3 ? `${e.classes.slice(0, 2).join(", ")} and ${e.classes.length - 2} more` : e.classes.join(", ")}
        </span>
      ),
    },
    {
      key: "subjects",
      header: "Papers",
      width: 220,
      render: (e) => (
        <span className="grid">
          <span>
            {e.subjects.length} {e.subjects.length === 1 ? "subject" : "subjects"} · <span className="mtb-num">{e.totalMax}</span> marks
          </span>
          <span className="mtb-cell-secondary exm-clip" title={e.subjects.map((s) => s.name).join(", ")}>
            {e.subjects.map((s) => s.name).join(", ")}
          </span>
        </span>
      ),
    },
    {
      key: "progress",
      header: "Marks submitted",
      width: 170,
      render: (e) => {
        const pct = e.papersTotal ? Math.round((e.papersDone / e.papersTotal) * 100) : 0;
        return (
          <span className="grid gap-1">
            <span className="text-small text-ink-muted">
              <span className="mtb-num text-ink">{e.papersDone}</span> of {e.papersTotal} papers
            </span>
            <span className="mtb-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of papers submitted`}>
              <span style={{ width: `${pct}%` }} />
            </span>
          </span>
        );
      },
    },
    { key: "students", header: "Candidates", align: "right", width: 104, render: (e) => <span className="mtb-num">{formatCount(e.students)}</span> },
    { key: "status", header: "Status", width: 224, render: (e) => <ExamStatus exam={e} /> },
  ];

  return (
    <ExamsScreen>
      <PageHeader
        title="Exams"
        actions={
          canManage && !readOnly ? (
            <Link to="/exams/new" className={buttonClassName({ variant: "primary" })}>
              <Icon name="plus" size={18} />
              New exam
            </Link>
          ) : undefined
        }
      />
      <ExamsNav />

      {exams.isError && <LoadError what="Exams" error={exams.error} onRetry={() => void exams.refetch()} />}

      {search.cycle && (
        <Banner
          tone="info"
          icon="calendar"
          title={cycle ? `${cycle.name}: ${cycleDays(cycle)}${cycle.levelName ? ` · ${cycle.levelName} wing` : ""}` : "Exams of one exam calendar entry"}
          actions={
            <Link to="/exams" className={buttonClassName({ size: "sm" })}>
              Show every exam
            </Link>
          }
        >
          Only the {cycle?.kind === "TEST" ? "tests" : "exams"} of this calendar entry are listed: its type, with the first paper on one of its days.
        </Banner>
      )}

      {/* five figures: two, three, then all five to a row, so the fifth never sits alone (07-Dec-2026); icons brand,
          brand, green, then amber where something waits, as on the Exams list board */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Exams this session" icon="exams" loading={exams.isLoading} value={<AnimatedNumber value={counts?.termExams ?? 0} format={formatCount} />} foot="Term and board exams" onClick={() => {
            setCategory("EXAMS");
            setPage(1);
          }} />
        <StatCard label="Tests this session" icon="listChecks" loading={exams.isLoading} value={<AnimatedNumber value={counts?.tests ?? 0} format={formatCount} />} foot={`${formatCount(counts?.declared ?? 0)} declared · ${formatCount(counts?.draft ?? 0)} in draft in all`} onClick={() => {
            setCategory("TEST");
            setPage(1);
          }} />
        <StatCard label="Ready to declare" icon="lock" tone="success" loading={exams.isLoading} value={<AnimatedNumber value={counts?.ready ?? 0} format={formatCount} />} foot={counts?.ready ? "Every mark is in" : "None waiting"} onClick={() => {
            setStatus("READY");
            setPage(1);
          }} />
        <StatCard label="Marks missing" icon="alertCircle" tone={(counts?.missingMarks ?? 0) > 0 ? "warning" : "neutral"} loading={exams.isLoading} value={<AnimatedNumber value={counts?.missingMarks ?? 0} format={formatCount} />} foot="Across draft exams" onClick={() => {
            setStatus("MISSING");
            setPage(1);
          }} />
        <StatCard label="Reopen requests" icon="unlock" tone={counts?.reopenPending ? "warning" : "neutral"} loading={exams.isLoading} value={<AnimatedNumber value={counts?.reopenPending ?? 0} format={formatCount} />} foot="Need an admin's decision" />
      </div>

      {todo.length > 0 && (
        <Panel id="exams-todo" title="What needs doing" description="Exams that are waiting on someone, most urgent first." rise={1}>
          <ul className="m-0 grid list-none gap-2 p-0">
            {todo.slice(0, 6).map((t, i) => (
              <li key={`${t.e.id}-${t.cta}`} className="mtb-slide-in" style={{ "--i": i } as CSSProperties}>
                <button type="button" onClick={() => open(t.e.id)} className="flex w-full items-center gap-3 rounded-md border border-border bg-surface-raised px-3 py-2.5 text-left hover:border-brand">
                  <span className={`grid size-9 shrink-0 place-content-center rounded-full ${t.tone === "success" ? "bg-success-tint text-success-ink" : "bg-warning-tint text-warning-ink"}`}>
                    <Icon name={t.icon} size={18} />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <span className="font-medium">{examTitle(t.e)}</span>
                    <span className="truncate text-small text-ink-muted">
                      {t.text}
                      {ctx.campus === "ALL" ? ` · ${campusLabel(t.e.campus)}` : ""}
                    </span>
                  </span>
                  <span className="text-small font-medium text-brand-ink">{t.cta}</span>
                  <Icon name="chevronRight" size={16} className="text-ink-subtle" />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="exm-list">
        <DataTable
          className="exm-list-frame"
          toolbarClassName="exm-list-toolbar"
          scrollClassName="exm-list-scroll"
          caption={`Exams, ${campusLabel(ctx.campus)}, Session ${formatSession(ctx.session)}`}
          columns={columns}
          rows={pageRows}
          loading={exams.isLoading}
          skeletonRows={5}
          pagination={total > PAGE ? <Pagination page={shownPage} pageSize={PAGE} total={total} onPageChange={setPage} /> : undefined}
          onRowClick={(e) => open(e.id)}
          toolbar={
            // Labelled filters on one even row (search, class, section, status), the kind of exam on its own row under
            // them with how many exams match on the right (07-Dec-2026, Exams list board).
            <div className="grid w-full">
              <div className="exm-list-filters sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
                <Input
                  label="Search"
                  aria-label="Search exams"
                  placeholder="Search exam, type or section"
                  icon="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
                <Select
                  label="Class"
                  value={classShort}
                  onChange={(e) => {
                    setClassShort(e.target.value);
                    setSection("");
                    setPage(1);
                  }}
                  options={[{ value: "", label: "Every class" }, ...(classes.data ?? []).map((c) => ({ value: c.short, label: c.name }))]}
                />
                <Select
                  label="Section"
                  value={section}
                  disabled={!classShort}
                  onChange={(e) => {
                    setSection(e.target.value);
                    setPage(1);
                  }}
                  options={[{ value: "", label: classShort ? "Every section" : "Choose a class first" }, ...sections.map((s) => ({ value: s, label: `${classShort}-${s}` }))]}
                />
                <Select
                  label="Status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as StatusFilter);
                    setPage(1);
                  }}
                  options={[
                    { value: "ALL", label: "Every status" },
                    { value: "MISSING", label: "Marks missing" },
                    { value: "READY", label: "Ready to declare" },
                    { value: "DECLARED", label: "Declared" },
                  ]}
                />
              </div>
              <div className="exm-list-kinds">
                <div className="max-w-full overflow-x-auto">
                  <Segmented
                    aria-label="Exam type"
                    value={category}
                    onChange={(v) => {
                      setCategory(v as typeof category);
                      setPage(1);
                    }}
                    options={CATEGORY_OPTIONS}
                  />
                </div>
                {data && (
                  <span className="mtb-num text-small text-ink-muted" aria-live="polite">
                    {formatCount(total)} {total === 1 ? "exam" : "exams"}
                  </span>
                )}
              </div>
            </div>
          }
          empty={
            exams.isError ? (
              <EmptyState icon="alertCircle" title="Exams couldn't be loaded" description="Check the connection and try again." action={<Button onClick={() => void exams.refetch()}>Try again</Button>} />
            ) : (
              <EmptyState
                icon="exams"
                title={filtered ? "No exams match" : `No exams for ${campusLabel(ctx.campus)} in ${formatSession(ctx.session)}`}
                description={filtered ? "Clear the search, or choose another class, section, type or status." : "Set up an exam with its subjects and date sheet, and it appears here."}
                action={
                  canManage && !readOnly && !filtered ? (
                    <Link to="/exams/new" className={buttonClassName({ variant: "primary" })}>
                      New exam
                    </Link>
                  ) : undefined
                }
              />
            )
          }
        />
      </div>
    </ExamsScreen>
  );
}
