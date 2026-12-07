import { dashboardQueries } from "@mtb/api";
import { Banner, Button } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { RequirePermission } from "../../app/shell/page";
import { useCan, useCtx } from "../../app/session";
import { ActivityCard, UpcomingCard } from "./ActivityCard";
import { ApprovalsCard } from "./ApprovalsCard";
import { AttendanceCard } from "./AttendanceCard";
import { AttendanceToday } from "./AttendanceToday";
import { Hero } from "./Hero";
import "./dashboard.css";

export function DashboardPage() {
  const ctx = useCtx();
  const canApprove = useCan("approvals.decide");
  const summary = useQuery(dashboardQueries.summary(ctx));
  const approvals = useQuery({ ...dashboardQueries.approvals(ctx), enabled: canApprove });
  const s = summary.data;

  useEffect(() => {
    document.title = "Dashboard · MTB";
  }, []);

  return (
    <RequirePermission permission="dashboard.view" page="the dashboard">
      {/* Keyed by campus and session so the charts draw in again when the context changes. */}
      <div key={`${ctx.campus}:${ctx.session}`} className="mtb-dash grid w-full grid-cols-[minmax(0,1fr)] gap-4">
        <Hero s={s} approvals={approvals.data?.length} />
        {summary.isError && (
          <Banner tone="danger" title="The dashboard figures could not be loaded." actions={<Button size="sm" variant="secondary" onClick={() => void summary.refetch()}>Try again</Button>}>
            {summary.error.message}
          </Banner>
        )}
        {/*
          Change request, 03-Dec-2026: no fee figures here (they stay in Fees and its reports). The main column holds
          today's attendance, students and staff, then attendance by class, approvals and activity; the side panel
          holds the calendar's upcoming events. On a narrow screen the panel comes right after the two cards. Spacing,
          sizes and colours follow the approved board (.design-canvas/project/Main.dc.html, 07-Dec-2026).
        */}
        <div className="mtb-dash-layout">
          <div className="mtb-dash-area-att">
            <AttendanceToday s={s} />
          </div>
          <aside className="mtb-dash-area-side" aria-label="Upcoming events">
            <UpcomingCard s={s} />
          </aside>
          <div className="mtb-dash-area-rest">
            <AttendanceCard s={s} />
            {canApprove ? (
              <div className="mtb-dash-pair">
                {/* The card rises in by itself (DashCard), like "Recent activity" beside it. */}
                <div className="mtb-dash-approvals min-w-0">
                  <ApprovalsCard />
                </div>
                <ActivityCard s={s} />
              </div>
            ) : (
              <ActivityCard s={s} wide />
            )}
          </div>
        </div>
      </div>
    </RequirePermission>
  );
}
