import { attendanceQueries, metaQueries, type RegisterCode } from "@mtb/api";
import { formatCount, formatLongDate, type IsoDate } from "@mtb/domain";
import { Banner, buttonClassName, DatePicker, EmptyState, Icon, Panel, Select, Skeleton, StatCard, Button } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RequireSingleCampus } from "../../app/shell/page";
import { useCtx, useReadOnly } from "../../app/session";
import { DaySummary, SUMMARY_LABEL } from "./RegisterPage";
import { AttendanceShell, lastOpenDay, MARK_ORDER, pctText, PrintSheet, QueryError, stagger, teacherText, useSections, useSessionSpan } from "./shared";

export interface ClassSummarySearch {
  /** The class-section, "7-B". */
  cls?: string;
  date?: IsoDate;
}

/** "7" and "B" from "7-B" (section names may contain dashes). */
const splitClass = (classSection: string) => {
  const i = classSection.indexOf("-");
  return i < 0 ? { cls: classSection, section: "" } : { cls: classSection.slice(0, i), section: classSection.slice(i + 1) };
};

/**
 * Attendance › Class summary (change request 03-Dec-2026, Module 04): choose a class and a section and see the day's
 * breakdown: how many are present, absent, on leave and late, and who, with a printout. It reads the class's register
 * of that day, so it always agrees with the register.
 */
export function ClassSummaryPage({ search, setSearch }: { search: ClassSummarySearch; setSearch: (next: ClassSummarySearch) => void }) {
  const ctx = useCtx();
  const readOnly = useReadOnly();
  const span = useSessionSpan();
  const sections = useSections();
  // The classes' names from Setup ("Class 7", "First Year"), as the other class pickers show them; the short code until they load.
  const classInfo = useQuery({ ...metaQueries.classes(ctx.campus), enabled: ctx.campus !== "ALL" });
  const classLabel = (short: string) => classInfo.data?.find((c) => c.short === short)?.name ?? short;
  const list = sections.data ?? [];
  const classes = [...new Set(list.map((s) => splitClass(s.classSection).cls))];
  const chosen = list.find((s) => s.classSection === search.cls);
  const cls = chosen ? splitClass(chosen.classSection).cls : "";
  const inClass = list.filter((s) => splitClass(s.classSection).cls === cls);
  const defaultDay = readOnly ? lastOpenDay(span.last, span.weeklyOff) : span.today;
  const day = search.date ?? defaultDay;
  const q = useQuery({ ...attendanceQueries.register(ctx, chosen?.classSection ?? "", day), enabled: ctx.campus !== "ALL" && !!chosen && (span.ready || !readOnly || !!search.date) });
  const reg = chosen ? q.data : undefined;

  const marked = !!reg && !reg.closed && reg.status !== "NOT_MARKED";
  const count = (c: RegisterCode) => (reg?.students ?? []).filter((s) => s.code === c).length;
  const n = { P: count("P"), A: count("A"), L: count("L"), LT: count("LT") };
  const total = n.P + n.A + n.L + n.LT;
  const percent = total ? Math.round(((n.P + n.LT) / total) * 1000) / 10 : null;
  const names = (c: RegisterCode) => (reg?.students ?? []).filter((s) => s.code === c);
  const rows = Math.max(0, ...MARK_ORDER.map((c) => names(c).length));

  return (
    <AttendanceShell
      title="Class summary"
      actions={
        <Button icon="printer" disabled={!marked} onClick={() => window.print()}>
          Print
        </Button>
      }
    >
      <RequireSingleCampus action="a class summary">
        <div className="mtb-card att-pick-card">
          <div className="min-w-0">
            <Select
              label="Class"
              value={cls}
              onChange={(e) => {
                const first = list.find((s) => splitClass(s.classSection).cls === e.target.value);
                setSearch({ ...search, cls: first?.classSection });
              }}
              options={[{ value: "", label: "Choose a class" }, ...classes.map((c) => ({ value: c, label: classLabel(c) }))]}
            />
          </div>
          <div className="min-w-0">
            <Select
              label="Section"
              disabled={!cls}
              value={chosen?.classSection ?? ""}
              onChange={(e) => setSearch({ ...search, cls: e.target.value })}
              options={cls ? inClass.map((s) => ({ value: s.classSection, label: s.classSection })) : [{ value: "", label: "Choose a class first" }]}
            />
          </div>
          <div className="min-w-0">
            <DatePicker label="Day" value={day} today={span.today} minDate={span.starts} maxDate={span.last} onValueChange={(d) => setSearch({ ...search, date: d && d !== defaultDay ? d : undefined })} />
          </div>
        </div>

        {!chosen && (
          <div className="mtb-card">
            <EmptyState icon="listChecks" title="Choose a class and a section" description="The summary shows how many students are present, absent, on leave and late that day, and who they are." />
          </div>
        )}
        {chosen && q.isError && <QueryError what={`The ${chosen.classSection} summary`} error={q.error} onRetry={() => void q.refetch()} />}
        {chosen && q.isLoading && <Skeleton height={320} />}

        {reg?.closed && (
          <div className="mtb-card">
            <EmptyState icon="calendar" title={`No attendance — ${reg.closed.name}`} description={`${reg.classSection} has no register on ${formatLongDate(day)}. Choose another day.`} />
          </div>
        )}
        {reg && !reg.closed && reg.status === "NOT_MARKED" && (
          <Banner
            tone="warning"
            title={`The ${reg.classSection} register for ${formatLongDate(day)} is not marked.`}
            actions={
              <Link to="/attendance/register/$classSection" params={{ classSection: reg.classSection }} search={{ date: day === defaultDay ? undefined : day } as never} className={buttonClassName({ size: "sm" })}>
                Open the register
              </Link>
            }
          >
            There is nothing to summarise until the register is submitted.
          </Banner>
        )}

        {reg && marked && (
          <>
            <div className="att-kpis att-kpis-5">
              <div style={stagger(0)}>
                <StatCard label={<span className="text-status-present-ink">Present</span>} value={formatCount(n.P)} foot={`of ${formatCount(reg.students.length)} students`} />
              </div>
              <div style={stagger(1)}>
                <StatCard label={<span className="text-status-absent-ink">Absent</span>} value={formatCount(n.A)} foot={n.A ? "Listed below" : "Nobody is absent"} />
              </div>
              <div style={stagger(2)}>
                <StatCard label={<span className="text-status-leave-ink">On leave</span>} value={formatCount(n.L)} foot={n.L ? "Listed below" : "Nobody is on leave"} />
              </div>
              <div style={stagger(3)}>
                <StatCard label={<span className="text-status-late-ink">Late</span>} value={formatCount(n.LT)} foot="Counted as attended" />
              </div>
              <div style={stagger(4)}>
                <StatCard label="Attended" value={pctText(percent)} foot="Present and late, of those marked" />
              </div>
            </div>
            <Panel
              id="att-class-summary"
              rise={1}
              title={`${reg.classSection} · ${formatLongDate(day)}`}
              description={`Class teacher ${teacherText(reg.classTeacher)}. From the register of the day.`}
              actions={
                <Link to="/attendance/register/$classSection" params={{ classSection: reg.classSection }} search={{ date: day === defaultDay ? undefined : day } as never} className="att-open">
                  Open the register
                  <Icon name="chevronRight" size={14} />
                </Link>
              }
            >
              <DaySummary students={reg.students} codeOf={(s) => s.code} wide />
            </Panel>

            <PrintSheet title="Class attendance summary" scope={`${reg.classSection} · ${formatLongDate(day)} · Class teacher ${teacherText(reg.classTeacher)}`}>
              <table>
                <thead>
                  <tr>
                    <th>Students</th>
                    {MARK_ORDER.map((c) => (
                      <th key={c}>{SUMMARY_LABEL[c]}</th>
                    ))}
                    <th>Attended</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{reg.students.length}</td>
                    {MARK_ORDER.map((c) => (
                      <td key={c}>{n[c]}</td>
                    ))}
                    <td>{pctText(percent)}</td>
                  </tr>
                </tbody>
              </table>
              <table style={{ marginTop: "10pt" }}>
                <thead>
                  <tr>
                    {MARK_ORDER.map((c) => (
                      <th key={c} className="l">
                        {SUMMARY_LABEL[c]} ({n[c]})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: rows }, (_, i) => (
                    <tr key={i}>
                      {MARK_ORDER.map((c) => {
                        const s = names(c)[i];
                        return (
                          <td key={c} className="l">
                            {s ? `${s.rollNo ? `${s.rollNo}. ` : ""}${s.name}` : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </PrintSheet>
          </>
        )}
      </RequireSingleCampus>
    </AttendanceShell>
  );
}
