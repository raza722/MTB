import { createFileRoute } from "@tanstack/react-router";
import { VersionsPage } from "../../../features/timetable";

/** /timetable/history — the saved copies of the campus's timetable, date-wise: view or restore one. */
export const Route = createFileRoute("/_app/timetable/history")({ component: VersionsPage });
