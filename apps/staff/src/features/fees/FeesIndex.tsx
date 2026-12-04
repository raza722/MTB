import { Navigate } from "@tanstack/react-router";
import { useCan } from "../../app/session";

/** /fees — cashiers land on the counter, a bank clerk on the bank desk; the accountant and the principal on the reports. */
export function FeesIndex() {
  const collect = useCan("fees.collect");
  const bank = useCan("fees.bank");
  const reports = useCan("fees.reports");
  if (collect) return <Navigate to="/fees/counter" replace />;
  if (bank) return <Navigate to="/fees/bank-desk" replace />;
  if (reports) return <Navigate to="/fees/reports" replace />;
  return <Navigate to="/fees/vouchers" replace />;
}
