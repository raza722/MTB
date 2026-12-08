// Attendance › Summary (user, 27-Nov-2026: a module page opens the report instead of drawing its own). The month by
// month, class and day by day figures, the low-attendance list and the daily figures are reports now.
import { campusLabel } from "../../app/shell/campus";
import { useCtx } from "../../app/session";
import { ReportLinks } from "../reports/links";
import { AttendanceShell } from "./shared";

export function SummaryPage() {
  const ctx = useCtx();
  return (
    <AttendanceShell
      title="Attendance summary"
      meta={<span className="text-small text-ink-muted">{ctx.campus === "ALL" ? "All campuses" : campusLabel(ctx.campus)} · each opens in Reports</span>}
    >
      <ReportLinks
        title="Attendance reports"
        links={[
          { id: "att-summary", title: "Attendance month by month", description: "The share of students attended in each month of the session, with school days and vacations." },
          { id: "att-summary", f: { show: "classes" }, title: "Attendance by class", description: "Each class and section over the last 14 school days: attended, marked and %." },
          { id: "att-summary", f: { show: "days" }, title: "Attendance day by day", description: "The last 14 school days, one row a day: attended, marked and %." },
          { id: "att-daily" },
          { id: "att-low" },
          { id: "att-monthly-register" },
          { id: "att-leave" },
        ]}
      />
    </AttendanceShell>
  );
}
