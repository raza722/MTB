import { notificationsQueries, REPORT_MODULE_LABEL, reportsQueries, type ReportCell, type ReportColumnKind, type ReportJob, type ReportModule } from "@mtb/api";
import { formatCount, formatDate, formatPercent, formatRs, formatTime, pakistanToday } from "@mtb/domain";
import { Button, Icon, StatusBadge, useToast, type IconName } from "@mtb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useCtx } from "../../app/session";
import { Page, PageHeader } from "../../app/shell/page";
import { SubNav, type SubNavItem } from "../../app/shell/SubNav";

/** "1 row", "2,867 rows": a report's size in words. */
export const rowsText = (n: number): string => (n === 1 ? "1 row" : `${formatCount(n)} rows`);
import "./reports.css";

export const MODULE_ICON: Record<ReportModule, IconName> = {
  FEES: "fees",
  STUDENTS: "students",
  ADMISSIONS: "admissions",
  ATTENDANCE: "attendance",
  EXAMS: "exams",
  ACCOUNTS: "accounts",
  HR: "hr",
  TIMETABLE: "calendar",
  LIBRARY: "book",
  WAREHOUSE: "warehouse",
  TRANSPORT: "mapPin",
  MESSAGES: "sms",
};

export const moduleLabel = (m: ReportModule) => REPORT_MODULE_LABEL[m];

/** A background report is still being prepared: the jobs list is then followed closely. */
export const anyJobRunning = (jobs: ReportJob[] | undefined) => jobs?.some((j) => j.status === "QUEUED" || j.status === "RUNNING") ?? false;

/** With nothing preparing, the jobs list is only looked at again now and then (it was every 20 s) (audit, 07-Dec-2026). */
export const JOBS_IDLE_POLL_MS = 60_000;

/** Page, header and the report centre's tabs; watches background jobs and says when one is ready. */
export function ReportsShell({ title, context, actions, meta, children }: { title: string; context?: ReactNode; actions?: ReactNode; meta?: ReactNode; children: ReactNode }) {
  const ctx = useCtx();
  const jobs = useQuery({ ...reportsQueries.jobs(ctx), refetchInterval: (q) => (anyJobRunning(q.state.data) ? 1500 : JOBS_IDLE_POLL_MS) });
  const running = jobs.data?.filter((j) => j.status === "QUEUED" || j.status === "RUNNING").length ?? 0;
  const ready = jobs.data?.filter((j) => j.status === "READY").length ?? 0;
  const nav: SubNavItem[] = [
    { to: "/reports", label: "All reports", icon: "file", exact: true },
    { to: "/reports/jobs", label: running ? `Downloads · ${running} preparing` : `Downloads${ready ? ` (${ready})` : ""}`, icon: "download" },
    { to: "/reports/scheduled", label: "Scheduled", icon: "clock" },
  ];
  return (
    <Page>
      <PageHeader title={title} {...(context !== undefined ? { context } : {})} {...(actions ? { actions } : {})} {...(meta ? { meta } : {})} />
      <SubNav items={nav} label="Reports" />
      <ReportJobsWatcher jobs={jobs.data} />
      {children}
    </Page>
  );
}

/**
 * Tells the user when a background report finishes (a toast with a link), and refreshes the bell.
 * The report centre mounts it on its own pages; the bell (bell.tsx) lists the same jobs' notifications everywhere.
 */
export function ReportJobsWatcher({ jobs }: { jobs: ReportJob[] | undefined }) {
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const seen = useRef<Map<string, ReportJob["status"]> | null>(null);
  useEffect(() => {
    if (!jobs) return;
    const before = seen.current;
    const next = new Map(jobs.map((j) => [j.id, j.status] as const));
    seen.current = next;
    if (!before) return;
    for (const j of jobs) {
      const was = before.get(j.id);
      if ((was === "QUEUED" || was === "RUNNING") && j.status === "READY") {
        void queryClient.invalidateQueries({ queryKey: notificationsQueries.list().queryKey });
        toast({
          title: `${j.reportName} is ready`,
          message: `${j.format === "SCREEN" ? "Open it on screen" : j.format === "EXCEL" ? "Excel file" : "PDF"} · ${rowsText(j.rowCount ?? 0)}. It is also under the bell and in Downloads.`,
          duration: 9000,
          action: (
            <Button size="sm" onClick={() => void navigate({ to: j.format === "SCREEN" || j.format === "PDF" ? "/reports/$reportId" : "/reports/jobs", ...(j.format === "SCREEN" || j.format === "PDF" ? { params: { reportId: j.reportId }, search: { job: j.id } } : {}) } as never)}>
              {j.format === "EXCEL" ? "Go to Downloads" : "Open"}
            </Button>
          ),
        });
      }
      if ((was === "QUEUED" || was === "RUNNING") && j.status === "FAILED") {
        // The bell lists failures too ("… could not be prepared"); it no longer polls quickly (audit, 07-Dec-2026).
        void queryClient.invalidateQueries({ queryKey: notificationsQueries.list().queryKey });
        toast({ tone: "danger", title: `${j.reportName} could not be prepared`, message: j.error ?? "Open it on screen to see why, then try again." });
      }
    }
  }, [jobs, toast, navigate, queryClient]);
  return null;
}

export const slide = (i: number) => ({ "--i": Math.min(i, 12) }) as CSSProperties;

/** One wording for failed requests in every module. */
export { errorText, LoadError } from "../../app/shell/load-error";

/** A cell as text (Excel export, print, search). */
export function cellText(v: ReportCell, kind: ReportColumnKind): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    if (kind === "money") return formatRs(v);
    if (kind === "percent") return formatPercent(v);
    if (kind === "count") return formatCount(v);
    return String(v);
  }
  if (kind === "date" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return v;
}

const STATUS_TONES: Array<[RegExp, "success" | "warning" | "danger" | "info" | "neutral"]> = [
  [/^(approved|offered|delivered|posted|admitted|paid|present)$/i, "success"],
  [/^(waiting|waiting list|registered|queued|sent)$/i, "warning"],
  [/^(failed|not selected|not approved|expelled|struck off|cancelled)$/i, "danger"],
  [/^(left|passed out)$/i, "neutral"],
];
export function statusTone(text: string): "success" | "warning" | "danger" | "info" | "neutral" {
  return STATUS_TONES.find(([re]) => re.test(text))?.[1] ?? "info";
}

export function JobStatus({ job }: { job: ReportJob }) {
  if (job.status === "READY") return <StatusBadge status="success">Ready</StatusBadge>;
  if (job.status === "FAILED") return <StatusBadge status="danger">Failed</StatusBadge>;
  if (job.status === "EXPIRED") return <StatusBadge status="neutral">Expired</StatusBadge>;
  return (
    <span className="grid gap-1">
      <span className="text-small text-ink-muted">{job.status === "QUEUED" ? "Waiting to start…" : `Preparing · ${job.progress}%`}</span>
      <span className="mtb-meter rpt-progress" role="progressbar" aria-valuenow={job.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${job.reportName}: ${job.progress}% prepared`}>
        <span style={{ width: `${job.progress}%` }} />
      </span>
    </span>
  );
}

export const formatLabel = (f: ReportJob["format"]) => (f === "EXCEL" ? "Excel" : f === "PDF" ? "PDF" : "On screen");
export const FormatIcon = ({ f }: { f: ReportJob["format"] }) => <Icon name={f === "EXCEL" ? "listChecks" : f === "PDF" ? "printer" : "eye"} size={14} />;
/** "Today 06:00 PM" for a moment on today's date in Pakistan, else "11-Nov-2026 06:00 PM" (server times are UTC). */
export const timeText = (iso: string) => (pakistanToday(new Date(iso)) === pakistanToday() ? `Today ${formatTime(iso)}` : `${formatDate(iso)} ${formatTime(iso)}`);
