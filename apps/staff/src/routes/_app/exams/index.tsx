import { createFileRoute, redirect } from "@tanstack/react-router";
import { ExamsPage } from "../../../features/exams/ExamsPage";
import { idParam } from "../../../app/search";

/**
 * Old links: /exams?exam=<id> opens that exam; /exams?view=grading opens the grading rules. /exams?cycle=<id> lists
 * the exams of one exam calendar entry (Exams › Calendar, Module 06).
 */
interface LegacySearch {
  exam?: string;
  view?: "grading";
  cycle?: string;
}

export const Route = createFileRoute("/_app/exams/")({
  validateSearch: (s: Record<string, unknown>): LegacySearch => ({
    ...(idParam(s.exam) ? { exam: idParam(s.exam)! } : {}),
    ...(s.view === "grading" ? { view: "grading" as const } : {}),
    ...(idParam(s.cycle) ? { cycle: idParam(s.cycle)! } : {}),
  }),
  beforeLoad: ({ search }) => {
    if (search.exam) throw redirect({ to: "/exams/$examId", params: { examId: search.exam } });
    if (search.view === "grading") throw redirect({ to: "/exams/grading" });
  },
  component: ExamsPage,
});
