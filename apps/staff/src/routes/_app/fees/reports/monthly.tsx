import { createFileRoute, redirect } from "@tanstack/react-router";

/** Collection against target is a report now (27-Nov-2026: module pages open reports); old links land on it. */
export const Route = createFileRoute("/_app/fees/reports/monthly")({
  beforeLoad: () => {
    throw redirect({ to: "/reports/$reportId", params: { reportId: "fee-monthly-target" } });
  },
});
