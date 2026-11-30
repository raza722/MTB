// Fees › Reports › Daily collection (user, 27-Nov-2026: a module page opens the report instead of drawing its own). The
// collection figures live in Reports now; this page keeps the cashier's own work: closing today's cash and the day's
// cash closings.
import { feeSetupQueries } from "@mtb/api";
import { formatDate, formatRs, formatTime } from "@mtb/domain";
import { Button, Panel, StatusBadge } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page, PageHeader, RequirePermission } from "../../../app/shell/page";
import { useCan, useCtx, useReadOnly } from "../../../app/session";
import { ReportLinks } from "../../reports";
import { feeToday, FeesNav, LoadError, slide } from "../shared";
import { CloseCashPanel, type CollectionSearch } from "./CollectionReport";

export function CashPage({ search = {} }: { search?: CollectionSearch }) {
  const ctx = useCtx();
  const readOnly = useReadOnly();
  const canCollect = useCan("fees.collect");
  const [closing, setClosing] = useState(false);
  const today = feeToday();
  // a link from Accounts (a fee batch line) names one day; the reports open on it
  const from = search.from ?? today;
  const to = search.to ?? search.from ?? today;
  const range = `${from}|${to}`;
  const q = useQuery(feeSetupQueries.collection(ctx, { from: today, to: today, pageSize: 1 }));
  const closings = q.data?.closings ?? [];
  return (
    <RequirePermission permission="fees.reports" page="the daily collection">
      <Page>
        <PageHeader
          title="Daily collection"
          actions={
            canCollect && !readOnly && ctx.campus !== "ALL" ? (
              <Button variant="primary" icon="lock" onClick={() => setClosing(true)}>
                Close today's cash
              </Button>
            ) : undefined
          }
        />
        <FeesNav />
        <ReportLinks
          title={from === to ? `Collection on ${formatDate(from)}` : `Collection ${formatDate(from)} to ${formatDate(to)}`}
          description="The collection reports open on these dates; change the dates in the report."
          links={[
            { id: "fee-daily-summary", f: { date: from } },
            { id: "fee-receipt-register", f: { range } },
            { id: "fee-collection-heads", f: { range } },
            { id: "fee-collection-period", f: { range } },
            { id: "fee-cancellations", f: { range } },
            { id: "fee-monthly-target" },
          ]}
        />
        {q.isError && <LoadError what="Today's cash closings" error={q.error} onRetry={() => void q.refetch()} />}
        <Panel id="closings" title="Today's cash closings" description="Cash counted by each cashier at the end of the day, against the receipts they took.">
          {closings.length === 0 ? (
            <p className="m-0 text-small text-ink-muted">{q.isLoading ? "Loading…" : "No cashier has closed today's cash yet."}</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0 text-small">
              {closings.map((c, i) => (
                <li key={c.id} className="mtb-slide-in grid gap-0.5 rounded-md border border-border px-3 py-2" style={slide(i)}>
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {c.cashier} · {formatDate(c.date)}
                    </span>
                    {c.difference === 0 ? (
                      <StatusBadge status="success" icon="check">
                        Matches
                      </StatusBadge>
                    ) : (
                      <StatusBadge status="warning">{`${formatRs(Math.abs(c.difference))} ${c.difference < 0 ? "short" : "over"}`}</StatusBadge>
                    )}
                  </span>
                  <span className="text-ink-muted">
                    Expected {formatRs(c.expected)} · counted {formatRs(c.counted)} · closed {formatTime(c.closedAt)}
                    {c.note ? ` · ${c.note}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {closing && ctx.campus !== "ALL" && <CloseCashPanel campus={ctx.campus} onClose={() => setClosing(false)} />}
      </Page>
    </RequirePermission>
  );
}
