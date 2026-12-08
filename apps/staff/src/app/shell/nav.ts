import { can, type Permission } from "@mtb/api";
import type { IconName } from "@mtb/ui";
import { canTeach, useCtx, useSessionUser } from "../session";

/*
 * The main menu's entries, in their own file so pages can name the account's start page from the same list (the
 * "Go to my start page" button on a page the role can't open; audit, 07-Dec-2026).
 */

export interface NavItem {
  to:
    | "/dashboard"
    | "/teaching"
    | "/teaching/registers"
    | "/teaching/marks"
    | "/teaching/timetable"
    | "/teaching/classes"
    | "/teaching/leave"
    | "/students"
    | "/admissions"
    | "/attendance"
    | "/timetable"
    | "/exams"
    | "/activities"
    | "/fees"
    | "/accounts"
    | "/hr"
    | "/library"
    | "/warehouse"
    | "/transport"
    | "/sms"
    | "/reports"
    | "/setup"
    | "/settings";
  match: string;
  label: string;
  icon: IconName;
  /** Shown when the user has this permission (or any one of these). */
  permission?: Permission | Permission[];
  /** Active only on its own path, not on the pages under it (Teaching › Today is /teaching). */
  exact?: boolean;
  /** The Teaching items form their own group in the menu. */
  group?: "teaching";
}

/** Active for the item's own path and every sub-page under it (/students/KC-14823, /fees/reports/arrears …). */
export const isActive = (path: string, item: NavItem) => path === item.match || path === `${item.match}/` || (!item.exact && path.startsWith(`${item.match}/`));

/** Sidebar order from the brief. Items a role can't use are hidden. */
export const NAV: NavItem[] = [
  { to: "/dashboard", match: "/dashboard", label: "Dashboard", icon: "dashboard", permission: "dashboard.view" },
  // A teacher's own work (the former teacher app's screens). Teachers who also hold office rights see both.
  { to: "/teaching", match: "/teaching", label: "Today", icon: "home", permission: "teacher.app", exact: true, group: "teaching" },
  { to: "/teaching/registers", match: "/teaching/registers", label: "Registers", icon: "listChecks", permission: "teacher.app", group: "teaching" },
  // marks only with teacher.marks: in the old software the exam office entered marks, not teachers
  { to: "/teaching/marks", match: "/teaching/marks", label: "Marks", icon: "exams", permission: "teacher.marks", group: "teaching" },
  { to: "/teaching/timetable", match: "/teaching/timetable", label: "Timetable", icon: "clock", permission: "teacher.app", group: "teaching" },
  { to: "/teaching/classes", match: "/teaching/classes", label: "My classes", icon: "students", permission: "teacher.app", group: "teaching" },
  // own leave only with teacher.leave: in the old software the office recorded staff leave
  { to: "/teaching/leave", match: "/teaching/leave", label: "Leave", icon: "user", permission: "teacher.leave", group: "teaching" },
  { to: "/students", match: "/students", label: "Students", icon: "students", permission: "students.view" },
  { to: "/admissions", match: "/admissions", label: "Admissions", icon: "admissions", permission: "admissions.view" },
  { to: "/attendance", match: "/attendance", label: "Attendance", icon: "attendance", permission: "attendance.view" },
  { to: "/timetable", match: "/timetable", label: "Timetable", icon: "calendar", permission: "timetable.view" },
  { to: "/exams", match: "/exams", label: "Exams", icon: "exams", permission: "exams.view" },
  { to: "/activities", match: "/activities", label: "Activities", icon: "award", permission: "activities.view" },
  // /fees sends cashiers to the counter and everyone else (principal, accountant, admin) to the fee reports.
  { to: "/fees", match: "/fees", label: "Fees", icon: "fees", permission: "fees.view" },
  { to: "/accounts", match: "/accounts", label: "Accounts", icon: "accounts", permission: "accounts.view" },
  { to: "/hr", match: "/hr", label: "Staff & payroll", icon: "hr", permission: "hr.view" },
  { to: "/library", match: "/library", label: "Library", icon: "book", permission: "library.view" },
  { to: "/warehouse", match: "/warehouse", label: "Warehouse", icon: "warehouse", permission: "warehouse.view" },
  { to: "/transport", match: "/transport", label: "Transport", icon: "mapPin", permission: "transport.view" },
  { to: "/sms", match: "/sms", label: "SMS", icon: "sms", permission: "sms.view" },
  { to: "/reports", match: "/reports", label: "Reports", icon: "file", permission: "reports.view" },
  { to: "/setup", match: "/setup", label: "Setup", icon: "layers", permission: ["setup.manage", "setup.campus", "users.manage"] },
  { to: "/settings", match: "/settings", label: "Settings", icon: "settings" },
];

/** The menu entries this user's role can open. Teaching shows at any campus the person teaches at (and on "All campuses"). */
export function useNavItems(): NavItem[] {
  const user = useSessionUser();
  const { campus } = useCtx();
  return NAV.filter((n) => !n.permission || (Array.isArray(n.permission) ? n.permission : [n.permission]).some((p) => (n.group === "teaching" ? canTeach(user, campus, p) : can(user, p, campus))));
}

/** Where this account starts: its first menu entry (the dashboard for most, Teaching › Today for a teacher). */
export function useStartPage(): NavItem | undefined {
  return useNavItems().find((n) => n.to !== "/settings");
}
