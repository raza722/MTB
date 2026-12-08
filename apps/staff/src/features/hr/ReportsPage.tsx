import { RequirePermission } from "../../app/shell/page";
import { useCtx } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { ReportLinks } from "../reports/links";
import { HrShell, today } from "./shared";

/** The old tabs of this page; kept so old links (?report=…) still open it. */
export type HrReport = "strength" | "salary" | "salary-history" | "attendance" | "experience";

/**
 * Staff reports: every staff report now lives in Reports (user, 27-Nov-2026: a module page opens the report instead of
 * drawing its own). Strength, salary register, salary history, attendance summary and experience became the reports
 * hr-strength, hr-salary-sheet, hr-salary-history, hr-staff-attendance and hr-experience.
 */
export function HrReportsPage(_: { report?: HrReport; setReport?: (r: HrReport) => void }) {
  const ctx = useCtx();
  return (
    <RequirePermission permission="hr.view" page="Staff reports">
      <HrShell title="Staff reports" context={`${campusLabel(ctx.campus)} · each report opens in Reports, on screen first, then prints or exports to Excel`}>
        <ReportLinks
          title="Staff reports"
          links={[
            { id: "hr-staff-list" },
            { id: "hr-strength" },
            { id: "hr-staff-attendance", note: "Present, absent, leave, late, rest days and hours worked for a month." },
            { id: "hr-leave" },
            { id: "hr-experience", f: { asOf: today() } },
            { id: "hr-increments" },
            { id: "hr-salary-sheet" },
            { id: "hr-salary-history" },
            { id: "hr-loans" },
          ]}
        />
        <p className="m-0 text-small text-ink-muted">Salary slips print from the salary sheet in Payroll; a staff member's card prints from their profile.</p>
      </HrShell>
    </RequirePermission>
  );
}
