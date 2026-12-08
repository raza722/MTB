import { admissionsQueries, type AdmissionsApplicant, type AdmissionsPipeline } from "@mtb/api";
import { formatCount, formatSession } from "@mtb/domain";
import { AnimatedNumber, buttonClassName, DataTable, Panel, Segmented, Skeleton, StatCard } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Page, PageHeader } from "../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../app/session";
import { LoadError, stagger } from "../students/shared";
import { AdmitPanel } from "./AdmitPanel";
import { ApplicantPanel } from "./ApplicantPanel";
import { PipelineView } from "./PipelineView";
import { AdmissionsSubNav } from "./shared";

export type AdmissionsTab = "pipeline" | "merit" | "duplicates";

export interface AdmissionsPageProps {
  view: "board" | "table";
  applicant: string;
  onChange: (patch: { view?: "board" | "table"; applicant?: string }) => void;
}

interface FunnelStep {
  key: string;
  label: string;
  value: number;
  note: string;
}

/** Every step from the stage counts of the whole session, counted in applications (a child entered twice, or
 * withdrawn and applying again, has two), so each step holds the ones after it: offered includes those admitted
 * since. The number of children comes from the server (`children`, one person counted once). */
function funnelOf(d: AdmissionsPipeline, enquiries: number): FunnelStep[] {
  const c = d.counts;
  const applications = c.APPLIED + c.TEST + c.MERIT + c.OFFERED + c.ADMITTED + c.WITHDRAWN;
  return [
    { key: "enq", label: "Enquiries", value: enquiries, note: `${formatCount(d.openEnquiries)} still open` },
    { key: "app", label: "Applications", value: applications, note: `${formatCount(d.children)} ${d.children === 1 ? "child" : "children"} · ${formatCount(c.WITHDRAWN)} withdrawn` },
    { key: "test", label: "Tested or interviewed", value: c.MERIT + c.OFFERED + c.ADMITTED, note: `${c.TEST} booked for a test` },
    { key: "offer", label: "Offered a seat", value: c.OFFERED + c.ADMITTED, note: `${c.OFFERED} waiting to complete` },
    { key: "adm", label: "Admitted", value: c.ADMITTED, note: `through Admissions · ${d.admittedThisWeek} this week` },
  ];
}

/** Share of the step before that reached this step. None when the step also counts applications that skipped the one before (most applications are walk-ins, not enquiries), since a rate above 100% would mean nothing. */
function rateOf(steps: FunnelStep[], i: number): number | null {
  const prev = steps[i - 1];
  const s = steps[i]!;
  if (!prev || !prev.value || s.value > prev.value) return null;
  return Math.round((s.value / prev.value) * 100);
}

/** Enquiry to admission as one funnel: how many applications reach each step. */
function Funnel({ d, enquiries }: { d: AdmissionsPipeline | undefined; enquiries: number | undefined }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const steps = d && enquiries !== undefined ? funnelOf(d, enquiries) : [];
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <Panel
      id="funnel"
      rise={5}
      title="From enquiry to admission"
      description={d ? `Session ${formatSession(d.session)}: how many applications reach each step` : "How many applications reach each step"}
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
      {!d || enquiries === undefined ? (
        <div className="grid gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={28} />
          ))}
        </div>
      ) : view === "chart" ? (
        <ol className="m-0 grid list-none gap-2.5 p-0" aria-label="Admissions funnel">
          {steps.map((s, i) => {
            const conv = rateOf(steps, i);
            return (
              <li key={s.key} className="mtb-slide-in grid items-center gap-x-4 gap-y-1 sm:grid-cols-[180px_minmax(0,1fr)_120px]" style={stagger(i)}>
                <span className="grid">
                  <b className="text-small font-medium text-ink">{s.label}</b>
                  <span className="text-small text-ink-muted">{s.note}</span>
                </span>
                <span className="relative h-7 overflow-hidden rounded-md bg-surface-sunken" aria-hidden="true">
                  <span className="mtb-meter-animate absolute inset-y-0 left-0 rounded-md" style={{ width: `${Math.max(2, (s.value / max) * 100)}%`, background: "var(--chart-1)", opacity: 1 - i * 0.12 }} />
                </span>
                <span className="flex items-baseline justify-end gap-2">
                  <b className="text-title-3 tabular-nums text-ink">{formatCount(s.value)}</b>
                  {conv !== null && <span className="text-small tabular-nums text-ink-muted">{conv}%</span>}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <DataTable
          caption="Admissions funnel"
          rows={steps.map((s, i) => ({ ...s, id: s.key, conv: rateOf(steps, i) === null ? "—" : `${rateOf(steps, i)}%` }))}
          stickyHeader={false}
          density="dense"
          columns={[
            { key: "label", header: "Step" },
            { key: "value", header: "Applications", align: "right", render: (s) => <b className="tabular-nums">{formatCount(s.value)}</b> },
            { key: "conv", header: "From the step before", align: "right" },
            { key: "note", header: "Note" },
          ]}
        />
      )}
    </Panel>
  );
}

/** Admissions overview: headline figures, the funnel, and the pipeline board with every applicant one click away. */
export function AdmissionsPage({ view, applicant, onChange }: AdmissionsPageProps) {
  const ctx = useCtx();
  const navigate = useNavigate();
  const canManage = useCan("admissions.manage");
  const readOnly = useReadOnly();
  // The header figures only (counts are over the whole session; the board and table page their own rows).
  const pipeline = useQuery(admissionsQueries.pipeline(ctx, { pageSize: 1 }));
  // The funnel needs only how many enquiries the session has; the pipeline sends the open ones' count but not the total,
  // so the list is still read (shared with the Enquiries page) and only its length kept (audit, 07-Dec-2026).
  const enquiries = useQuery({ ...admissionsQueries.enquiries(ctx), select: (list) => list.length });
  const [admitting, setAdmitting] = useState<AdmissionsApplicant | null>(null);
  const d = pipeline.data;
  const total = d ? Object.values(d.counts).reduce((a, b) => a + b, 0) : undefined;
  const marking = d ? d.counts.TEST : 0;

  return (
    <Page>
      <PageHeader
        title="Admissions"
        meta={total !== undefined ? <span className="text-small text-ink-muted tabular-nums">{formatCount(total)} applications this session</span> : undefined}
        actions={
          canManage && !readOnly ? (
            <>
              <Link to="/admissions/enquiries" search={(prev: Record<string, unknown>) => ({ ...prev, new: true }) as never} className={buttonClassName({})}>
                New enquiry
              </Link>
              <Link to="/admissions/new" className={buttonClassName({ variant: "primary" })}>
                New application
              </Link>
            </>
          ) : undefined
        }
      />
      <AdmissionsSubNav />
      {pipeline.isError && <LoadError what="admissions pipeline" error={pipeline.error} onRetry={() => void pipeline.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="mtb-rise" style={stagger(1)}>
          <StatCard label="Open enquiries" icon="phone" loading={!d} value={d ? <AnimatedNumber value={d.openEnquiries} format={formatCount} /> : undefined} foot="waiting for a follow-up call" onClick={() => void navigate({ to: "/admissions/enquiries" })} />
        </div>
        <div className="mtb-rise" style={stagger(2)}>
          <StatCard label="Booked for a test" icon="edit" tone="info" loading={!d} value={d ? <AnimatedNumber value={marking} format={formatCount} /> : undefined} foot="tests and marks to enter" onClick={() => void navigate({ to: "/admissions/tests" })} />
        </div>
        <div className="mtb-rise" style={stagger(3)}>
          <StatCard label="Offers waiting" icon="send" tone="warning" loading={!d} value={d ? <AnimatedNumber value={d.counts.OFFERED} format={formatCount} /> : undefined} foot="applicants still to complete admission" onClick={() => void navigate({ to: "/admissions/offers" })} />
        </div>
        <div className="mtb-rise" style={stagger(4)}>
          <StatCard label="Admitted" icon="checkCircle" loading={!d} value={d ? <AnimatedNumber value={d.counts.ADMITTED} format={formatCount} /> : undefined} {...(d && d.admittedThisWeek ? { delta: d.admittedThisWeek, deltaLabel: `+${d.admittedThisWeek} this week` } : {})} foot="through Admissions this session" />
        </div>
      </div>
      <Funnel d={d} enquiries={enquiries.data} />
      <Panel id="pipeline" rise={6} title="Pipeline" description="Every application by stage. Open one to record the fee, book the test, offer a seat or admit.">
        <PipelineView counts={d?.counts} view={view} onViewChange={(v) => onChange({ view: v })} showCampus={ctx.campus === "ALL"} onOpen={(id) => onChange({ applicant: id })} />
      </Panel>
      <ApplicantPanel
        id={applicant || null}
        onClose={() => onChange({ applicant: "" })}
        onAdmit={(a) => {
          onChange({ applicant: "" });
          setAdmitting(a);
        }}
      />
      <AdmitPanel applicant={admitting} open={admitting !== null} onClose={() => setAdmitting(null)} />
    </Page>
  );
}
