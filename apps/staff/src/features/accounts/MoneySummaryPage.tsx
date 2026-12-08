// Accounts › Money summary (requirements revision #01, R1, 30-Nov-2026): "a simple report of monthly received +
// receivable (distinct; separate), expenses combined (payable and paid, separate, and their difference: how much earnt +
// spent + paid + payable + left), uses a date range". One column per month, a total, and one line under each figure
// saying what it is. Fee figures come from the fee office, expense figures from posted vouchers (one source each). The
// same figures are the report acc-money-summary (print, Excel, schedule).
import { ACCOUNTS_MONEY_CHANNEL_LABEL, accountsQueries, type AccountsMoneyChannel, type AccountsMoneyRow, type AccountsMoneySummary } from "@mtb/api";
import { formatDate, formatRs, type IsoDate } from "@mtb/domain";
import { Button, buttonClassName, cx, DatePicker, EmptyState, Segmented, Skeleton, StatCard } from "@mtb/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useCtx } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { footerBoxes } from "../../app/print/letterhead";
import { ReportLinkButton } from "../reports/links";
import { AccountsShell, accToday, asOfFor, DocHead, LoadError, monthShort, printAmt, sessionStartOf, slide } from "./shared";

export interface MoneySummarySearch {
  from?: string;
  to?: string;
  channel?: AccountsMoneyChannel;
}

const SOURCE_LABEL: Record<AccountsMoneyRow["source"], string> = { FEES: "Fee office", ACCOUNTS: "Accounts", BOTH: "Both" };

/** "Rs 12,500", "−Rs 3,000", "–" for nothing. */
const money = (v: number) => (v === 0 ? "–" : formatRs(v));

function findRow(d: AccountsMoneySummary | undefined, key: string): AccountsMoneyRow | undefined {
  return d?.sections.flatMap((s) => s.rows).find((r) => r.key === key);
}

/** /accounts/money-summary — earned, received, receivable, spent, paid, payable and what is left, month by month. */
export function MoneySummaryPage({ search, setSearch }: { search: MoneySummarySearch; setSearch: (next: MoneySummarySearch) => void }) {
  const ctx = useCtx();
  const asOf = asOfFor(ctx.session);
  const start = sessionStartOf(ctx.session);
  const from = search.from ?? start;
  const to = search.to ?? asOf;
  const channel = search.channel ?? "all";
  const q = useQuery({ ...accountsQueries.moneySummary(ctx, { from, to, channel }), placeholderData: keepPreviousData });
  const d = q.data;
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrinting(false);
  }, [printing]);

  const monthStart = `${asOf.slice(0, 7)}-01`;
  const period = from === start && to === asOf ? "session" : from === monthStart && to === asOf ? "month" : "custom";
  const end = d ? formatDate(d.to) : formatDate(to);
  const cards: Array<{ key: string; label: string; foot: string; tone?: "info" | "warning" | "danger" | "neutral" }> = [
    { key: "earned", label: "Earned (billed)", foot: "Fees and fines due in the dates" },
    { key: "received", label: channel === "all" ? "Received" : `Received (${channel === "cash" ? "cash" : "bank & online"})`, foot: "Taken at the fee counter" },
    { key: "receivable.end", label: "Receivable", foot: `Students owe on ${end}`, tone: "warning" },
    { key: "spent", label: "Spent", foot: "Expenses booked in Accounts" },
    { key: "paid", label: channel === "all" ? "Paid" : `Paid (${channel === "cash" ? "cash" : "bank & online"})`, foot: "Paid out of cash and bank" },
    { key: "payable", label: "Payable", foot: `Owed and not paid on ${end}`, tone: "warning" },
    { key: "net.left", label: "Left", foot: "Received less paid", tone: "info" },
    { key: "net.surplus", label: "Surplus or deficit", foot: "Earned less spent", tone: "info" },
  ];

  return (
    <AccountsShell
      title="Money summary"
      context={`${campusLabel(ctx.campus)} · ${formatDate(from)} to ${formatDate(to)}`}
      actions={
        <>
          <ReportLinkButton id="acc-money-summary" f={{ range: `${from}|${to}`, channel: channel === "all" ? undefined : channel }} className={buttonClassName({ variant: "secondary" })}>
            Open as report
          </ReportLinkButton>
          {d && (
            <Button icon="printer" onClick={() => setPrinting(true)}>
              Print
            </Button>
          )}
        </>
      }
    >
      <section className="mtb-card mtb-rise grid gap-4 p-5" aria-label="Choose the dates and the money">
        <div className="grid gap-4 md:grid-cols-[180px_180px_auto_auto] md:items-end">
          <DatePicker label="From" value={from} onValueChange={(v) => setSearch({ ...search, from: v ?? undefined })} today={accToday()} maxDate={accToday()} />
          <DatePicker label="To" value={to} onValueChange={(v) => setSearch({ ...search, to: v ?? undefined })} today={accToday()} maxDate={accToday()} />
          <Segmented
            aria-label="Period"
            value={period}
            onChange={(v) => setSearch({ ...search, from: v === "month" ? monthStart : undefined, to: undefined })}
            options={[{ value: "month", label: "This month" }, { value: "session", label: "Session" }, ...(period === "custom" ? [{ value: "custom", label: "Custom" }] : [])]}
          />
          <Segmented
            aria-label="Cash or bank"
            value={channel}
            onChange={(v) => setSearch({ ...search, channel: v === "all" ? undefined : (v as AccountsMoneyChannel) })}
            options={(["all", "cash", "bank"] as AccountsMoneyChannel[]).map((c) => ({ value: c, label: c === "all" ? "Cash and bank" : c === "cash" ? "Cash only" : "Bank & online" }))}
          />
        </div>
        <p className="m-0 text-small text-ink-muted">
          Fees come from the fee office (charges and receipts); expenses from posted vouchers in Accounts. Each figure is counted once. Up to 24 months.
        </p>
      </section>

      {q.error && !d ? (
        <LoadError what="The money summary" error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((c, i) => {
              const r = findRow(d, c.key);
              return (
                <div key={c.key} className="mtb-rise" style={slide(i)}>
                  <StatCard label={c.label} loading={!d} value={r ? formatRs(r.total) : formatRs(0)} foot={c.foot} {...(c.tone ? { tone: c.tone } : {})} />
                </div>
              );
            })}
          </div>

          {!d ? (
            <div className="mtb-card grid gap-3 p-5" aria-busy="true" aria-label="Loading the money summary">
              <Skeleton height={22} width="30%" />
              <Skeleton height={320} />
            </div>
          ) : d.months.length === 0 ? (
            <div className="mtb-card">
              <EmptyState icon="calendar" title="No months in these dates" description="Choose a From date on or before the To date." />
            </div>
          ) : (
            <section className={cx("mtb-card mtb-rise", q.isFetching && "opacity-70")} aria-label="Money summary by month">
              <div className="acc-ms-wrap">
                <table className="acc-ms">
                  <caption className="mtb-sr-only">
                    Money summary from {formatDate(d.from)} to {formatDate(d.to)}, {ACCOUNTS_MONEY_CHANNEL_LABEL[d.channel].toLowerCase()}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="acc-ms-line">
                        Figure
                      </th>
                      {d.months.map((m) => (
                        <th key={m.month} scope="col" className="num">
                          {monthShort(m.month)} {m.month.slice(2, 4)}
                        </th>
                      ))}
                      <th scope="col" className="num">
                        Total
                      </th>
                    </tr>
                  </thead>
                  {d.sections.map((s) => (
                    <tbody key={s.key}>
                      <tr className="acc-ms-sec">
                        <th scope="rowgroup" colSpan={d.months.length + 2}>
                          {s.title}
                        </th>
                      </tr>
                      {s.rows.map((r) => (
                        <tr key={r.key} className={cx(r.strong && "is-strong", r.level > 0 && "is-sub")}>
                          <th scope="row" className="acc-ms-line">
                            <span className="acc-ms-label">
                              {r.label}
                              {r.level === 0 && <span className={cx("acc-chip", r.source === "FEES" ? "tone-info" : r.source === "ACCOUNTS" ? "tone-brand" : undefined)}>{SOURCE_LABEL[r.source]}</span>}
                            </span>
                            {r.definition && <span className="acc-ms-def">{r.definition}</span>}
                          </th>
                          {r.values.map((v, i) => (
                            <td key={d.months[i]?.month ?? i} className={cx("num", v < 0 && "is-neg")}>
                              {money(v)}
                            </td>
                          ))}
                          <td className={cx("num acc-ms-total", r.total < 0 && "is-neg")} title={r.kind === "POSITION" ? `On ${formatDate(d.to)}` : "Sum of the months"}>
                            {money(r.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
              {d.notes.length > 0 && (
                <ul className="acc-ms-notes">
                  {d.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {printing && d && <MoneySummaryDoc d={d} />}
    </AccountsShell>
  );
}

/** The printed money summary (A4 landscape): letterhead, dates, every line with its meaning, the notes. */
function MoneySummaryDoc({ d }: { d: AccountsMoneySummary }) {
  return (
    <div className="acc-print-only acc-print-landscape mtb-print-area" aria-hidden="true">
      <article className="acc-doc">
        <DocHead title="MONEY SUMMARY" />
        <div className="acc-doc-dates">
          <span>
            <b>Money :</b>
            {ACCOUNTS_MONEY_CHANNEL_LABEL[d.channel]}
          </span>
          <span>
            <b>Date From :</b>
            {formatDate(d.from as IsoDate)}
            <b>Date To :</b>
            {formatDate(d.to as IsoDate)}
          </span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Figure</th>
              {d.months.map((m) => (
                <th key={m.month} className="num" style={{ textAlign: "center" }}>
                  {monthShort(m.month)} {m.month.slice(0, 4)}
                </th>
              ))}
              <th className="num" style={{ textAlign: "center" }}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {d.sections.map((s) => [
              <tr key={s.key}>
                <td colSpan={d.months.length + 2} style={{ fontWeight: 700, background: "#eee" }}>
                  {s.title}
                </td>
              </tr>,
              ...s.rows.map((r) => (
                <tr key={`${s.key}-${r.key}`}>
                  <td style={{ paddingLeft: r.level > 0 ? 18 : 6, fontWeight: r.strong ? 700 : 400 }}>
                    {r.label}
                    {r.definition && <div style={{ fontSize: 9, lineHeight: "11px", fontWeight: 400, color: "#444" }}>{r.definition}</div>}
                  </td>
                  {r.values.map((v, i) => (
                    <td key={d.months[i]?.month ?? i} className="num">
                      {v === 0 ? "" : printAmt(v)}
                    </td>
                  ))}
                  <td className="num" style={{ fontWeight: 700 }}>
                    {r.total === 0 ? "" : printAmt(r.total)}
                  </td>
                </tr>
              )),
            ])}
          </tbody>
        </table>
        {d.notes.map((n) => (
          <p key={n} className="m-0 mt-1" style={{ fontSize: 10 }}>
            {n}
          </p>
        ))}
        <style>{`@page acc-a4l { ${footerBoxes()} }`}</style>
      </article>
    </div>
  );
}
