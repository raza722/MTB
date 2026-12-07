import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "../../../features/exams/CalendarPage";

/** /exams/calendar — the exam calendar: each exam and test of the session with its first and last day (Module 06). */
export const Route = createFileRoute("/_app/exams/calendar")({ component: CalendarPage });
