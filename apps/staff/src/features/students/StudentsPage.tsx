import { ENROLMENT_STATUS_LABEL, metaQueries, studentsApi, studentsQueries, type EnrolmentStatusCode, type FeeStatusCode, type StudentListDetail, type StudentListQuery, type StudentStrength, type StudentSummary, photoUrl } from "@mtb/api";
import { formatCnic, formatCount, formatDate, formatMobile, looksLikeCnic, plural } from "@mtb/domain";
import {
  AnimatedNumber,
  Avatar,
  Banner,
  Button,
  buttonClassName,
  DataTable,
  EmptyState,
  Input,
  Money,
  Pagination,
  Panel,
  Segmented,
  SegmentedBar,
  Select,
  Skeleton,
  StatCard,
  StatusBadge,
  useToast,
  type Column,
  type SortState,
} from "@mtb/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, RequirePermission } from "../../app/shell/page";
import { useCan, useCtx } from "../../app/session";
import { AddressLabelsPanel } from "./documents/AddressLabelsPanel";
import { EnrolmentBadge, LoadError, stagger, StudentsSubNav } from "./shared";
import "./students.css";

export { EnrolmentBadge };

export interface StudentsSearch {
  q?: string;
  cls?: string;
  sec?: string;
  /** Group (stream), in classes that have groups. */
  grp?: string;
  status?: EnrolmentStatusCode;
  fee?: FeeStatusCode;
}

/** Headline figures: enrolled, new admissions, leavers and families. `failed`: the figures didn't load, so no skeletons. */
function StrengthCards({ s, failed = false }: { s: StudentStrength | undefined; failed?: boolean }) {
  const navigate = useNavigate();
  const loading = !s && !failed;
  const none = failed && !s ? "—" : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="mtb-rise" style={stagger(1)}>
        <StatCard label="Enrolled" icon="students" loading={loading} value={s ? <AnimatedNumber value={s.enrolled} format={formatCount} /> : none} foot={s ? `${formatCount(s.girls)} girls · ${formatCount(s.boys)} boys` : undefined} />
      </div>
      <div className="mtb-rise" style={stagger(2)}>
        <StatCard
          label="New this session"
          icon="admissions"
          tone="info"
          loading={loading}
          value={s ? <AnimatedNumber value={s.newThisSession} format={formatCount} /> : none}
          {...(s && s.newThisWeek ? { delta: s.newThisWeek, deltaLabel: `+${s.newThisWeek} this week` } : {})}
          foot="joined in this session's intake, every route"
        />
      </div>
      <div className="mtb-rise" style={stagger(3)}>
        <StatCard
          label="Left this session"
          icon="logout"
          tone={s && s.struckOff > 0 ? "warning" : "neutral"}
          loading={loading}
          value={s ? <AnimatedNumber value={s.leftThisSession} format={formatCount} /> : none}
          foot={s ? `${s.struckOff} struck off now, can be restored` : undefined}
          onClick={() => void navigate({ to: "/students/leaving" })}
        />
      </div>
      <div className="mtb-rise" style={stagger(4)}>
        <StatCard
          label="Families"
          icon="home"
          loading={loading}
          value={s ? <AnimatedNumber value={s.families} format={formatCount} /> : none}
          foot={s ? `${s.crossCampusFamilies} with children at more than one campus` : undefined}
          onClick={() => void navigate({ to: "/students/families" })}
        />
      </div>
    </div>
  );
}

/** A class at this share of its seats or more is shown in the warning colour. */
const NEARLY_FULL = 85;

/** Whole percent of seats filled; null when the class has no seats set. */
function fillPercent(enrolled: number, seats: number): number | null {
  return seats > 0 ? Math.round((enrolled / seats) * 100) : null;
}

/**
 * Seats filled per class, as tiles (chart) or a table. Each tile draws one column per section; choosing a tile lists
 * its sections below, with a button that filters the student list to that class (design option B, 19-Nov-2026).
 */
function StrengthPanel({ s, failed = false, onPick }: { s: StudentStrength | undefined; failed?: boolean; onPick: (cls: string) => void }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [picked, setPicked] = useState<string | null>(null);
  const classes = (s?.classes ?? []).filter((c) => c.enrolled > 0);
  // Columns in every tile share one scale (the largest section anywhere), so tiles compare with each other.
  const largest = Math.max(1, ...classes.flatMap((c) => c.sections.map((x) => x.enrolled)));
  const open = classes.find((c) => c.className === picked) ?? classes[0];
  const openSections = open ? open.sections.filter((x) => x.enrolled > 0) : [];
  const girls = s?.girls ?? 0;
  const boys = s?.boys ?? 0;
  return (
    <Panel
      id="strength"
      rise={5}
      title="Class strength"
      description={view === "chart" ? "Enrolled students against seats. Each column is one section; taller means more students." : "Enrolled students against seats, per class"}
      actions={
        <Segmented
          aria-label="Show as"
          value={view}
          onChange={(v) => setView(v as "chart" | "table")}
          options={[
            { value: "chart", label: "Chart" },
            { value: "table", label: "Table" },
          ]}
        />
      }
    >
      {!s && failed ? (
        <EmptyState icon="students" title="Class strength isn't available" description="The figures couldn't be loaded. Use Try again at the top of the page." />
      ) : !s ? (
        <div className="grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={28} />
          ))}
        </div>
      ) : classes.length === 0 ? (
        <EmptyState icon="students" title="No students enrolled" description="Students appear here once they are admitted." />
      ) : view === "chart" ? (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <SegmentedBar
              label="Enrolled students by gender"
              format={formatCount}
              segments={[
                { key: "girls", label: "Girls", value: girls, color: "var(--chart-1)" },
                { key: "boys", label: "Boys", value: boys, color: "var(--chart-2)" },
              ]}
            />
            <div className="flex flex-wrap gap-4 text-small text-ink-muted">
              <span className="flex items-center gap-2">
                <span className="mtb-chart-key" style={{ background: "var(--chart-1)" }} aria-hidden="true" /> Girls <b className="tabular-nums text-ink">{formatCount(girls)}</b>
              </span>
              <span className="flex items-center gap-2">
                <span className="mtb-chart-key" style={{ background: "var(--chart-2)" }} aria-hidden="true" /> Boys <b className="tabular-nums text-ink">{formatCount(boys)}</b>
              </span>
            </div>
          </div>
          <ul className="stu-tiles">
            {classes.map((c, i) => {
              const filled = fillPercent(c.enrolled, c.seats);
              const sections = c.sections.filter((x) => x.enrolled > 0);
              return (
                <li key={c.className} className="mtb-slide-in" style={stagger(i)}>
                  <button
                    type="button"
                    onClick={() => setPicked(c.className)}
                    aria-pressed={c.className === open?.className}
                    className={filled !== null && filled >= NEARLY_FULL ? "stu-tile is-nearly-full" : "stu-tile"}
                    aria-label={`${c.label}: ${c.enrolled} of ${c.seats} seats, ${sections.length} sections. Show its sections`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <b className="truncate text-title-3 font-semibold text-ink">{c.label}</b>
                      {filled !== null && <span className="stu-tile-pill">{filled}% full</span>}
                    </span>
                    <span className="stu-tile-cols" aria-hidden="true">
                      {sections.map((x) => (
                        <span key={x.section} title={`${x.section}: ${x.enrolled} students`} style={{ height: Math.max(3, Math.round((x.enrolled / largest) * 52)) }} />
                      ))}
                    </span>
                    <span className="flex items-baseline justify-between gap-2 text-small text-ink-muted">
                      <span className="tabular-nums">
                        <b className="text-title-2 font-semibold text-ink">{formatCount(c.enrolled)}</b> of {formatCount(c.seats)} seats
                      </span>
                      <span className="tabular-nums">{formatCount(Math.max(0, c.seats - c.enrolled))} free</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {open && (
            <div className="stu-tile-detail" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid gap-0.5">
                  <h3 className="m-0 text-body font-semibold text-ink">{open.label} sections</h3>
                  <span className="text-small tabular-nums text-ink-muted">
                    {openSections.length} {openSections.length === 1 ? "section" : "sections"} · largest {Math.max(...openSections.map((x) => x.enrolled))} · smallest {Math.min(...openSections.map((x) => x.enrolled))}
                  </span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => onPick(open.className)}>
                  Show these students
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {openSections.map((x) => (
                  <span key={x.section} className="stu-chip">
                    {x.section}
                    <b>{x.enrolled}</b>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <DataTable searchable={false}
          caption="Class strength"
          rows={classes.map((c) => ({ ...c, id: c.className }))}
          stickyHeader={false}
          density="dense"
          onRowClick={(c) => onPick(c.className)}
          columns={[
            { key: "label", header: "Class" },
            { key: "sections", header: "Sections", render: (c) => c.sections.filter((x) => x.enrolled > 0).map((x) => `${x.section} (${x.enrolled})`).join(", ") },
            { key: "girls", header: "Girls", align: "right", render: (c) => <span className="tabular-nums">{c.sections.reduce((a, x) => a + x.girls, 0)}</span> },
            { key: "boys", header: "Boys", align: "right", render: (c) => <span className="tabular-nums">{c.sections.reduce((a, x) => a + x.boys, 0)}</span> },
            { key: "enrolled", header: "Enrolled", align: "right", render: (c) => <b className="tabular-nums">{c.enrolled}</b> },
            { key: "seats", header: "Seats", align: "right", render: (c) => <span className="tabular-nums">{c.seats}</span> },
            { key: "free", header: "Free", align: "right", render: (c) => <span className="tabular-nums">{c.seats - c.enrolled}</span> },
          ]}
        />
      )}
    </Panel>
  );
}

/**
 * Builds a CSV of the rows on screen (the General Student List of the old reports), in the order on screen,
 * with the register columns: date of birth, gender, B-form, group, board roll no., previous school, guardian
 * mobile and address. Fee columns only for roles that see fees.
 */
function downloadCsv(rows: StudentSummary[], detail: Map<string, StudentListDetail>, withFees: boolean) {
  const head = [
    "G.R. no.",
    "Name",
    "Relation",
    "Father's name",
    "Date of birth",
    "Gender",
    "B-form no.",
    "Class",
    "Group",
    "Board roll no.",
    "Previous school",
    "Guardian mobile",
    "Address",
    "Campus",
    "Status",
    ...(withFees ? ["Fee status", "Balance (Rs)"] : []),
  ];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const body = rows.map((r) => {
    const d = detail.get(r.grNo);
    const roll = [d?.boardRollNo?.partI, d?.boardRollNo?.partII].filter(Boolean).join(" / ");
    return [
      r.grNo,
      r.name,
      r.relation,
      r.father,
      d?.dob ? formatDate(d.dob) : "",
      r.gender === "F" ? "Female" : "Male",
      d?.bForm ? formatCnic(d.bForm) : "",
      r.classSection,
      r.stream ?? "",
      roll,
      d?.previousSchool ?? "",
      d ? formatMobile(d.guardianMobile) : "",
      d?.address ?? "",
      r.campusName,
      ENROLMENT_STATUS_LABEL[r.status],
      ...(withFees ? [r.feeStatus, r.balance] : []),
    ]
      .map(esc)
      .join(",");
  });
  const blob = new Blob([`﻿${[head.map(esc).join(","), ...body].join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "students.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function StudentsPage({ search, setSearch }: { search: StudentsSearch; setSearch: (s: StudentsSearch) => void }) {
  const ctx = useCtx();
  const navigate = useNavigate();
  const canAdmit = useCan("admissions.manage");
  const canAdmissions = useCan("admissions.view");
  const canFees = useCan("fees.view");
  const toast = useToast();
  const [q, setQ] = useState(search.q ?? "");
  const [sort, setSort] = useState<SortState>({ key: "name", dir: "asc" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<unknown>>(new Set());
  const [labels, setLabels] = useState<{ grNos: string[]; title: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  useEffect(() => setQ(search.q ?? ""), [search.q]);
  useEffect(() => {
    const t = setTimeout(() => {
      if ((search.q ?? "") !== q) setSearch({ ...search, ...(q ? { q } : { q: undefined }) });
    }, 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [search, ctx.campus, ctx.session]);

  const classes = useQuery(metaQueries.classes(ctx.campus));
  const strength = useQuery(studentsQueries.strength(ctx));
  const listQuery: StudentListQuery = {
    ...(search.q ? { q: search.q } : {}),
    ...(search.cls ? { className: search.cls } : {}),
    ...(search.sec ? { section: search.sec } : {}),
    ...(search.grp ? { stream: search.grp } : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(search.fee ? { feeStatus: search.fee } : {}),
  };
  // GET /students has no paging (at most 2,000 rows), so the table pages on screen. The search is already debounced
  // into the URL; keeping the previous rows stops each search or filter dropping the table to skeletons (audit, 07-Dec-2026).
  const list = useQuery({ ...studentsQueries.list(ctx, listQuery), placeholderData: keepPreviousData });
  const family = list.data?.family;
  const chosenClass = classes.data?.find((c) => c.short === String(search.cls ?? ""));
  const sections = chosenClass?.sections ?? [];
  const groups = chosenClass?.groups ?? [];

  const rows = useMemo(() => {
    const items = [...(list.data?.items ?? [])];
    const dir = sort.dir === "asc" ? 1 : -1;
    items.sort((a, b) => {
      const k = sort.key as keyof StudentSummary;
      const av = a[k];
      const bv = b[k];
      return (typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv))) * dir;
    });
    return items;
  }, [list.data, sort]);
  const pageRows = rows.slice((page - 1) * 25, page * 25);

  const columns: Array<Column<StudentSummary>> = [
    { key: "photo", header: <span className="mtb-sr-only">Photo</span>, width: 52, render: (s) => <Avatar src={s.hasPhoto === false ? undefined : photoUrl.student(s.grNo)} name={s.name} size="sm" /> },
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (s) => (
        <span className="grid">
          <span className="mtb-cell-primary">{s.name}</span>
          {s.nameUr && (
            <span lang="ur" dir="rtl" className="urdu-small justify-self-start text-ink-muted">
              {s.nameUr}
            </span>
          )}
        </span>
      ),
    },
    { key: "grNo", header: "G.R.", width: 120, sortable: true, render: (s) => <span className="mtb-mono">{s.grNo}</span> },
    { key: "classSection", header: "Class", width: 90, sortable: true },
    ...(groups.length || rows.some((r) => r.stream) ? [{ key: "stream", header: "Group", width: 160, sortable: true, render: (s: StudentSummary) => s.stream ?? <span className="text-ink-subtle">—</span> } as Column<StudentSummary>] : []),
    { key: "father", header: "Father's name", sortable: true, render: (s) => `${s.relation} ${s.father}` },
    ...(ctx.campus === "ALL" || family ? [{ key: "campusName", header: "Campus", width: 150, sortable: true } as Column<StudentSummary>] : []),
    { key: "status", header: "Enrolment", width: 120, render: (s) => <EnrolmentBadge status={s.status} /> },
    ...(canFees
      ? [
          { key: "feeStatus", header: "Fee status", width: 120, render: (s: StudentSummary) => <StatusBadge status={s.feeStatus} /> } as Column<StudentSummary>,
          { key: "balance", header: "Balance", align: "right", width: 120, sortable: true, render: (s: StudentSummary) => <Money value={s.balance} /> } as Column<StudentSummary>,
        ]
      : []),
  ];

  const filtered = Boolean(search.q || search.cls || search.sec || search.grp || search.status || search.fee);
  const ticked = rows.filter((r) => selected.has(r.grNo));

  /** The download carries the register columns, fetched for exactly the rows on screen. */
  const download = async () => {
    setDownloading(true);
    try {
      const res = await studentsApi.listDetail(ctx, listQuery);
      downloadCsv(rows, new Map(res.items.map((x) => [x.grNo, x])), canFees);
    } catch {
      toast({ tone: "danger", title: "The list could not be downloaded", message: "Check the connection and try again." });
    } finally {
      setDownloading(false);
    }
  };

  const openLabels = () => {
    const chosen = ticked.length ? ticked : rows;
    const what = ticked.length ? `${ticked.length} ticked ${ticked.length === 1 ? "student" : "students"}` : filtered ? `${rows.length} students in this list` : `all ${rows.length} students`;
    setLabels({ grNos: chosen.map((r) => r.grNo), title: what });
  };

  return (
    <RequirePermission permission="students.view" page="Students">
      <Page>
        <PageHeader
          title="Students"
          meta={list.data ? <span className="text-small text-ink-muted">{formatCount(list.data.total)} {filtered ? "matching" : "students"}</span> : undefined}
          actions={
            <>
              {/* Held while the previous list stands in for a new search, so labels and the download match the filters. */}
              <Button icon="mapPin" disabled={!rows.length || list.isPlaceholderData} onClick={openLabels}>
                {ticked.length ? `Address labels (${ticked.length})` : "Address labels"}
              </Button>
              <Button icon="download" disabled={!rows.length || list.isPlaceholderData} loading={downloading} loadingLabel="Preparing…" onClick={() => void download()}>
                Download list
              </Button>
              {canAdmit && (
                <Link to="/admissions/new" className={buttonClassName({ variant: "primary" })}>
                  New admission
                </Link>
              )}
            </>
          }
        />
        <StudentsSubNav />
        {canAdmissions && strength.data && strength.data.duplicatesToReview > 0 && (
          <Banner
            tone="info"
            icon="merge"
            title={`${strength.data.duplicatesToReview} possible duplicate records to review`}
            actions={
              <Link to="/admissions/duplicates" className={buttonClassName({ size: "sm" })}>
                Review
              </Link>
            }
          >
            The same child may have been entered twice (for example at two campuses). Merging keeps the history of both records.
          </Banner>
        )}
        {strength.isError && <LoadError what="student figures" error={strength.error} onRetry={() => void strength.refetch()} />}
        {!filtered && <StrengthCards s={strength.data} failed={strength.isError} />}
        {!filtered && <StrengthPanel s={strength.data} failed={strength.isError} onPick={(cls) => setSearch({ cls })} />}
        {family && (
          <section className="mtb-card mtb-rise grid gap-3 p-5" aria-label="Family">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-title-2">{family.fatherName}'s family</h2>
              <span className="flex flex-wrap items-baseline gap-3 text-small text-ink-muted">
                <span>
                  Father's CNIC <span className="mtb-mono text-ink">{formatCnic(family.fatherCnic)}</span> · {plural(family.members.length, "child", "children")} across {plural(new Set(family.members.map((m) => m.campus)).size, "campus", "campuses")}
                </span>
                {family.familyId && (
                  <Link to="/students/families/$familyId" params={{ familyId: family.familyId }} className="font-medium text-brand-ink underline-offset-2 hover:underline">
                    Open family record
                  </Link>
                )}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {family.members.map((m, i) => (
                <button key={m.grNo} type="button" onClick={() => navigate({ to: "/students/$grNo", params: { grNo: m.grNo } })} className="mtb-slide-in flex items-center gap-3 rounded-lg border border-border p-3 text-left hover:bg-surface-hover" style={stagger(i)}>
                  <Avatar src={photoUrl.student(m.grNo)} name={m.name} />
                  <span className="grid min-w-0 flex-1">
                    <span className="font-medium">{m.name}</span>
                    <span className="text-small text-ink-muted">
                      <span className="mtb-mono">{m.grNo}</span> · <span className="whitespace-nowrap">{m.classSection}</span> · {m.campusName}
                    </span>
                  </span>
                  {canFees && <StatusBadge status={m.feeStatus} />}
                </button>
              ))}
            </div>
          </section>
        )}
        {/* With no rows the error takes the table's empty slot below; this banner is for a failed refresh over rows already shown. */}
        {list.isError && list.data && <LoadError what="student list" error={list.error} onRetry={() => void list.refetch()} />}
        <DataTable
          caption="Students"
          columns={columns}
          rows={pageRows}
          rowKey="grNo"
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          loading={list.isLoading}
          sort={sort}
          onSortChange={setSort}
          onRowClick={(s) => navigate({ to: "/students/$grNo", params: { grNo: s.grNo } })}
          empty={
            // A failed load is not "no students match" (audit, 07-Dec-2026).
            list.isError ? (
              <LoadError what="student list" error={list.error} onRetry={() => void list.refetch()} />
            ) : (
              <EmptyState
                icon="search"
                title="No students match"
                description={looksLikeCnic(q) ? "No family is registered with this CNIC. Check the 13 digits." : "Check the spelling, or search by G.R. number or father's CNIC."}
                action={filtered ? <Button size="sm" onClick={() => setSearch({})}>Clear filters</Button> : undefined}
              />
            )
          }
          toolbar={
            <div className="flex w-full flex-wrap items-end gap-3">
              <div className="min-w-64 flex-1">
                <Input label="Search" icon="search" placeholder="Name, G.R. or father's CNIC (with or without dashes)" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <Select
                label="Class"
                value={search.cls ?? ""}
                onChange={(e) => setSearch({ ...search, cls: e.target.value || undefined, sec: undefined, grp: undefined })}
                options={[{ value: "", label: "All classes" }, ...(classes.data ?? []).map((c) => ({ value: c.short, label: c.name }))]}
              />
              <Select label="Section" value={search.sec ?? ""} disabled={!search.cls} onChange={(e) => setSearch({ ...search, sec: e.target.value || undefined })} options={[{ value: "", label: "All" }, ...sections]} />
              {groups.length > 0 && <Select label="Group" value={search.grp ?? ""} onChange={(e) => setSearch({ ...search, grp: e.target.value || undefined })} options={[{ value: "", label: "All groups" }, ...groups]} />}
              <Select
                label="Enrolment"
                value={search.status ?? ""}
                onChange={(e) => setSearch({ ...search, status: (e.target.value || undefined) as EnrolmentStatusCode | undefined })}
                options={[{ value: "", label: "All" }, ...(Object.keys(ENROLMENT_STATUS_LABEL) as EnrolmentStatusCode[]).map((k) => ({ value: k, label: ENROLMENT_STATUS_LABEL[k] }))]}
              />
              {canFees && (
                <Select
                  label="Fee status"
                  value={search.fee ?? ""}
                  onChange={(e) => setSearch({ ...search, fee: (e.target.value || undefined) as FeeStatusCode | undefined })}
                  options={[
                    { value: "", label: "All" },
                    { value: "paid", label: "Paid" },
                    { value: "unpaid", label: "Unpaid" },
                    { value: "overdue", label: "Overdue" },
                  ]}
                />
              )}
              {filtered && (
                <Button variant="ghost" onClick={() => setSearch({})}>
                  Clear
                </Button>
              )}
              {selected.size > 0 && (
                <span className="flex items-center gap-2 text-small text-ink-muted" aria-live="polite">
                  {selected.size} ticked
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                    Untick all
                  </Button>
                </span>
              )}
            </div>
          }
          pagination={rows.length > 25 ? <Pagination page={page} pageSize={25} total={rows.length} onPageChange={setPage} /> : undefined}
        />
        {/* The server sends at most 2,000 rows (no paging in the contract yet, spec 01_students D2 / C4). */}
        {list.data && list.data.total > list.data.items.length && (
          <p className="m-0 text-small text-ink-muted" role="status">
            Showing the first {formatCount(list.data.items.length)} of {formatCount(list.data.total)} students. Search or choose a class to narrow the list.
          </p>
        )}
        <AddressLabelsPanel open={labels !== null} onClose={() => setLabels(null)} query={{ grNos: labels?.grNos ?? [] }} title={labels?.title ?? ""} />
      </Page>
    </RequirePermission>
  );
}
