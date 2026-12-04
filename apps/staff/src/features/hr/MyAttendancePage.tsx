import { Page, PageHeader } from "../../app/shell/page";
import { MyAttendanceCard, OnlineAttendanceCard } from "../teaching";

/**
 * /hr/my-attendance (Requirements Revision #01, R5): any staff member signed in to the staff app (teaching or not)
 * checks in and out online and sees this month's days. No permission of its own: the sign-in must be linked to a staff
 * record, and the person's campus must have online attendance switched on (Staff & payroll > Settings).
 */
export function MyAttendancePage() {
  return (
    <Page>
      <PageHeader title="My attendance" context="Check in and out online · your days this month" />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <OnlineAttendanceCard rise={0} showMonth={false} />
        <MyAttendanceCard rise={1} />
      </div>
    </Page>
  );
}
