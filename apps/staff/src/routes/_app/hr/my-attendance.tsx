import { createFileRoute } from "@tanstack/react-router";
import { MyAttendancePage } from "../../../features/hr";

/** /hr/my-attendance — the signed-in staff member's own check in / check out and this month's days (any staff sign-in). */
export const Route = createFileRoute("/_app/hr/my-attendance")({ component: MyAttendancePage });
