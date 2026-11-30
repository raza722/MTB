import { createFileRoute, redirect } from "@tanstack/react-router";

/** Arrears by class and student are reports now (27-Nov-2026: module pages open reports); old links land on the class one. */
export const Route = createFileRoute("/_app/fees/reports/arrears")({
  beforeLoad: () => {
    throw redirect({ to: "/reports/$reportId", params: { reportId: "fee-class-arrears" } });
  },
});
