import { createFileRoute } from "@tanstack/react-router";
import { ClassSummaryPage, type ClassSummarySearch } from "../../../features/attendance";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** /attendance/class-summary — a class and section's day: counts and names of those present, absent, on leave and late. */
export const Route = createFileRoute("/_app/attendance/class-summary")({
  validateSearch: (s: Record<string, unknown>): ClassSummarySearch => {
    const out: ClassSummarySearch = {};
    const cls = str(s.cls);
    if (cls) out.cls = cls;
    const date = str(s.date);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) out.date = date;
    return out;
  },
  component: function ClassSummaryRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <ClassSummaryPage search={search} setSearch={(next) => void navigate({ resetScroll: false, search: (prev) => ({ ...prev, cls: next.cls, date: next.date }) })} />;
  },
});
