import { feeSetupQueries } from "@mtb/api";
import { formatCount, formatPercent, formatRs } from "@mtb/domain";
import { AnimatedNumber, Icon, Panel, StatCard, type IconName } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Page, PageHeader, RequirePermission } from "../../../app/shell/page";
import { useLakhFoot } from "../../../app/preferences";
import { useCtx } from "../../../app/session";
import { ReportLinks } from "../../reports/links";
import { FeesNav, LoadError, slide } from "../shared";

/** The fee office's own pages (work, not reports): each still opens from here. */
const PAGES: Array<{ to: string; title: string; icon: IconName; what: string }> = [
  { to: "/fees/reports/collection", title: "Daily collection and cash closing", icon: "lock", what: "Close today's cash and see each cashier's closing; the collection reports open from it." },
  { to: "/fees/defaulters", title: "Defaulters and reminders", icon: "alertCircle", what: "Choose who owes, then send the reminder SMS in English or Urdu." },
  { to: "/fees/candidates", title: "Test fees", icon: "admissions", what: "Take test fees and print the test fee slip." },
  { to: "/fees/vouchers", title: "Voucher runs", icon: "file", what: "Every run of bank vouchers with how many are paid, part paid or overdue." },
  { to: "/fees/concessions", title: "Concessions and scholarships", icon: "award", what: "Ask for, approve and end concessions; siblings found automatically." },
  { to: "/fees/fines", title: "Fines, waivers and extra time", icon: "clock", what: "Late-fine rule per campus, waiver requests and student fines." },
  { to: "/fees/structure", title: "Fee structure", icon: "listChecks", what: "Fees by class, due dates and every change made." },
];

export function ReportsPage() {
  const lakh = useLakhFoot();
  const ctx = useCtx();
  const navigate = useNavigate();
  const q = useQuery(feeSetupQueries.overview(ctx));
  const o = q.data;
  const pct = o && o.month.target ? (o.month.collected / o.month.target) * 100 : 0;
  return (
    <RequirePermission permission="fees.reports" page="fee reports">
      <Page>
        <PageHeader title="Fee reports" />
        <FeesNav />
        {q.isError && <LoadError what="Today's figures" error={q.error} onRetry={() => void q.refetch()} />}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Collected today" icon="receipt" loading={q.isLoading} value={<AnimatedNumber value={o?.today.amount ?? 0} format={formatRs} />} foot={lakh(o?.today.amount ?? 0, `${formatCount(o?.today.receipts ?? 0)} receipts`)} onClick={() => void navigate({ to: "/reports/$reportId", params: { reportId: "fee-daily-summary" } })} />
          <StatCard
            label="This month"
            icon="trendUp"
            loading={q.isLoading}
            value={<AnimatedNumber value={o?.month.collected ?? 0} format={formatRs} />}
            meter={pct}
            meterLabel={`${formatPercent(pct, 0)} of the ${formatRs(o?.month.target ?? 0)} target`}
            foot={lakh(o?.month.collected ?? 0, `${formatPercent(pct, 0)} of ${formatRs(o?.month.target ?? 0)}`)}
            onClick={() => void navigate({ to: "/reports/$reportId", params: { reportId: "fee-monthly-target" } })}
          />
          <StatCard label="Students with overdue fees" icon="alertCircle" tone="warning" loading={q.isLoading} value={<AnimatedNumber value={o?.defaulters.students ?? 0} format={formatCount} />} foot={`${formatRs(o?.defaulters.amount ?? 0)} with late fine`} onClick={() => void navigate({ to: "/fees/defaulters" })} />
          <StatCard
            label="Waiting for a decision"
            icon="shield"
            tone={(o?.approvals.concessions ?? 0) + (o?.approvals.waivers ?? 0) > 0 ? "info" : "neutral"}
            loading={q.isLoading}
            value={<AnimatedNumber value={(o?.approvals.concessions ?? 0) + (o?.approvals.waivers ?? 0)} format={formatCount} />}
            foot={`${formatCount(o?.approvals.concessions ?? 0)} concessions · ${formatCount(o?.approvals.waivers ?? 0)} fine waivers`}
          />
        </div>
        <ReportLinks
          id="reports-collection"
          title="Money received"
          description="What came in, from whom, how and by which cashier. Each opens in Reports."
          links={[
            { id: "fee-daily-summary" },
            { id: "fee-receipt-register" },
            { id: "fee-collection-heads" },
            { id: "fee-collection-period" },
            { id: "fee-cancellations" },
            { id: "fee-monthly-target" },
            { id: "fee-candidate" },
          ]}
        />
        <ReportLinks
          id="reports-channel"
          title="Cash and bank"
          description="The cash side and the bank & online side apart, or both with each one's subtotal. Each opens in Reports with its Cash or bank filter set."
          links={[
            { id: "fee-daily-summary", f: { channel: "all" }, title: "Today: cash and bank side by side", description: "Each cashier's cash, bank, cheque and online, with the cash side, the bank side and the total." },
            { id: "fee-collection-period", f: { channel: "all" }, title: "Between dates: both, with subtotals", description: "Day by day: cash, bank & online and the combined amount." },
            { id: "fee-monthly-target", f: { channel: "all" }, title: "Month by month: cash and bank", description: "Each month's collection split into cash and bank & online, against the target." },
          ]}
        />
        <ReportLinks
          id="reports-arrears"
          title="Money owed"
          description="Worked out from each student's ledger with today's late fine. Each opens in Reports."
          links={[{ id: "fee-class-arrears" }, { id: "fee-student-arrears" }, { id: "fee-defaulters" }, { id: "fee-class-wise" }]}
        />
        <ReportLinks
          id="reports-concessions"
          title="Concessions"
          description="Who pays less and why. Each opens in Reports."
          links={[{ id: "fee-concessions" }, { id: "fee-concessions-class" }, { id: "fee-student-ledger" }]}
        />
        <Panel id="reports-pages" title="Fee office pages" description="Where the fee office works; reminders, approvals and cash closing happen here.">
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 xl:grid-cols-3">
            {PAGES.map((c, i) => (
              <li key={c.to} className="mtb-slide-in" style={slide(i)}>
                <Link to={c.to as never} className="group grid h-full content-start gap-2 rounded-lg border border-border bg-surface-raised p-4 no-underline transition-colors hover:border-brand">
                  <span className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-content-center rounded-full bg-brand-tint text-brand-ink">
                      <Icon name={c.icon} size={18} />
                    </span>
                    <span className="font-medium text-ink">{c.title}</span>
                    <Icon name="arrowRight" size={16} className="ml-auto text-ink-subtle transition-transform group-hover:translate-x-0.5" />
                  </span>
                  <span className="text-small text-ink">{c.what}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel id="reports-student" title="One student" description="Statements and receipts for a single family." rise={4}>
          <p className="m-0 text-small text-ink-muted">
            Open the student's profile and choose Fees for the running ledger, the printable statement and every receipt; or search a receipt number from the top bar.
          </p>
        </Panel>
      </Page>
    </RequirePermission>
  );
}
