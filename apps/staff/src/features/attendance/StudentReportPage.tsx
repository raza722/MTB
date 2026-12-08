// Attendance › Student reports (user, 27-Nov-2026: a module page opens the report instead of drawing its own). One
// student's attendance and a class's students (below a percentage) are the reports att-student and att-class-period;
// a link from a student's profile (?grNo=) or a class (?cls=) opens them on that student or class.
import type { IsoDate } from "@mtb/domain";
import { ReportLinks } from "../reports/links";
import { AttendanceShell } from "./shared";

export interface StudentReportSearch {
  view?: "student" | "class";
  grNo?: string;
  cls?: string;
  from?: IsoDate;
  to?: IsoDate;
  below?: number;
}

export function StudentReportPage({ search }: { search: StudentReportSearch; setSearch?: (s: StudentReportSearch) => void }) {
  const range = search.from && search.to ? `${search.from}|${search.to}` : undefined;
  return (
    <AttendanceShell title="Student attendance reports">
      <ReportLinks
        title={search.grNo ? `Attendance of ${search.grNo}` : "Student attendance reports"}
        links={[
          { id: "att-student", f: { grNo: search.grNo, range }, title: "One student: month by month", description: "Present, absent, leave, late and attendance % of one student for each month between two dates.", note: search.grNo ? undefined : "Type the G.R. number in the report." },
          { id: "att-student", f: { grNo: search.grNo, range, show: "days" }, title: "One student: days not present", description: "Every day one student was absent, on leave or late between two dates.", note: search.grNo ? undefined : "Type the G.R. number in the report." },
          { id: "att-class-period", f: { classSection: search.cls, range, below: search.below ? String(search.below) : undefined }, title: "A class over a period", description: "Every student of one class and section between two dates: present, absent, leave, late and %." },
          { id: "att-class-period", f: { classSection: search.cls, range, below: String(search.below ?? 75) }, title: `A class: students below ${search.below ?? 75}%`, description: "Only the students of one class whose attendance between two dates is under the line; change the line in the report." },
          { id: "att-low" },
        ]}
      />
    </AttendanceShell>
  );
}
