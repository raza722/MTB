import { ACCOUNTS_ALL_BANKS, ACCOUNTS_CONTROL_LABEL, accountsQueries, ApiError, type AccountsLedgerLine } from "@mtb/api";
import { formatCount, formatDate, formatRs, formatWeekday } from "@mtb/domain";
import { AnimatedNumber, AreaChart, Banner, Button, buttonClassName, Combobox, DataTable, DatePicker, EmptyState, Pagination, Panel, Segmented, Skeleton, StatCard, type Column } from "@mtb/ui";
import { ReportLinkButton } from "../reports/links";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useCtx } from "../../app/session";
import { campusLabel } from "../../app/shell/campus";
import { accountOptions, AccountsShell, accToday, asOfFor, Bal, balText, DocFoot, DocHead, errorText, lakhTick, LoadError, printAmt, printBal, sessionStartOf, shortDate, slide, TypeChip, useChart } from "./shared";
import { VoucherPeek } from "./VoucherPeek";

/** "1 line", "6,661 lines" ("1 lines" before, test run F-043). */
const plural = (n: number, one: string) => `${formatCount(n)} ${n === 1 ? one : `${one}s`}`;

export interface LedgerSearch {
  account?: string;
  from?: string;
  to?: string;
}

const PAGE = 100;

/** /accounts/ledger — one account's movements with a running balance; every line opens its voucher. */
export function LedgerPage({ search, setSearch }: { search: LedgerSearch; setSearch: (next: LedgerSearch) => void }) {
  const ctx = useCtx();
  const { accounts, byCode, q: chartQ } = useChart();
  const asOf = asOfFor(ctx.session);
  const start = sessionStartOf(ctx.session);
  // A ledger can start in the session before the one chosen (the year-end close shows as one line).
  const earliest = sessionStartOf(ctx.session - 1);
  const account = search.account ?? "";
  const from = search.from ?? start;
  const to = search.to ?? asOf;
  const q = useQuery({ ...accountsQueries.ledger(ctx, { account, from, to }), placeholderData: keepPreviousData });
  const [view, setView] = useState("chart");
  const [page, setPage] = useState(1);
  const [peek, setPeek] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => setPage(1), [account, from, to, ctx.campus]);
  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrinting(false);
  }, [printing]);

  const cashBank = accounts.filter((a) => a.postable && a.active && a.kind !== "OTHER");
  const banks = cashBank.filter((a) => a.kind === "BANK");
  const allBanks = account === ACCOUNTS_ALL_BANKS;
  const l = q.data;
  const acc = byCode.get(account) ?? l?.account;
  const isBank = acc?.kind === "BANK";
  /** The old "Manual #": the cheque or slip on a bank book, the bill or reference elsewhere. */
  const refOf = (r: AccountsLedgerLine) => (isBank ? (r.cheque ?? r.reference) : (r.reference ?? r.cheque)) ?? "";
  const normalSign = acc?.normalSide === "CREDIT" ? -1 : 1;
  const rows = l ? [...l.lines].reverse() : [];
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const monthStart = `${asOf.slice(0, 7)}-01`;

  const quick = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-small text-ink-muted">Quick:</span>
      {cashBank.map((a) => (
        <Button key={a.code} size="sm" variant={a.code === account ? "primary" : "secondary"} icon={a.kind === "CASH" ? "fees" : "building"} onClick={() => setSearch({ ...search, account: a.code })}>
          {a.kind === "CASH" ? (a.code === "1101" ? "Cash book" : a.name) : a.name.split(" — ")[0]}
        </Button>
      ))}
      {banks.length > 1 && (
        <Button size="sm" variant={allBanks ? "primary" : "secondary"} icon="building" onClick={() => setSearch({ ...search, account: ACCOUNTS_ALL_BANKS })}>
          All banks
        </Button>
      )}
    </div>
  );

  // Widths trimmed and long text cut to one line with line-clamp (truncate's no-wrap made the narration column as wide
  // as its longest line), so one account's ledger fits a 1280-1366px laptop without scrolling sideways (audit, 07-Dec-2026).
  const columns: Array<Column<AccountsLedgerLine>> = [
    { key: "date", header: "Date", width: 112, render: (r) => <span className="mtb-num">{formatDate(r.date)}</span> },
    {
      key: "no",
      header: "Voucher",
      width: 210,
      render: (r) => (
        <span className="flex items-center gap-2">
          <TypeChip type={r.type} />
          <span className="mtb-mono text-ink">{r.voucherNo}</span>
        </span>
      ),
    },
    { key: "ref", header: "Bill / ref no.", width: 112, render: (r) => <span className="mtb-mono">{refOf(r)}</span> },
    ...(allBanks
      ? [
          {
            key: "account",
            header: "Bank account",
            width: 160,
            render: (r: AccountsLedgerLine) => (
              <span className="grid min-w-0">
                <span className="mtb-mono text-ink-muted">{r.accountCode}</span>
                <span className="line-clamp-1 break-all" title={(r.accountName ?? "").split(" — ")[0]}>
                  {(r.accountName ?? "").split(" — ")[0]}
                </span>
              </span>
            ),
          },
        ]
      : []),
    ...(ctx.campus === "ALL" ? [{ key: "campus", header: "Campus", width: 70, render: (r: AccountsLedgerLine) => r.campus }] : []),
    {
      key: "narration",
      header: "Narration",
      minWidth: 140,
      render: (r) => {
        const more = [r.description, r.warehouseHead ? `Warehouse head: ${r.warehouseHead}` : ""].filter(Boolean).join(" · ");
        return (
          <span className="grid min-w-0">
            <span className="mtb-cell-primary line-clamp-1 break-all" title={r.narration}>
              {r.narration}
            </span>
            {more && (
              <span className="mtb-cell-secondary line-clamp-1 break-all" title={more}>
                {more}
              </span>
            )}
          </span>
        );
      },
    },
    { key: "debit", header: "Debit", align: "right", width: 120, render: (r) => (r.debit ? formatRs(r.debit) : "") },
    { key: "credit", header: "Credit", align: "right", width: 120, render: (r) => (r.credit ? formatRs(r.credit) : "") },
    { key: "balance", header: "Balance", align: "right", width: 150, render: (r) => <Bal value={r.balance} /> },
  ];

  return (
    <AccountsShell
      title="Ledger"
      actions={
        <>
          {account && (
            <ReportLinkButton id="acc-ledger" f={{ account, range: `${from}|${to}` }} className={buttonClassName({ variant: "secondary" })}>
              Open as report
            </ReportLinkButton>
          )}
          {l && l.lines.length > 0 ? <Button icon="printer" onClick={() => setPrinting(true)}>Print ledger</Button> : null}
        </>
      }
    >
      <section className="mtb-card mtb-rise grid gap-4 p-5" aria-label="Choose the account and dates">
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_180px_180px_auto] md:items-end">
          <Combobox
            label="Account"
            options={accountOptions(accounts)}
            value={account && !allBanks ? account : null}
            onValueChange={(v) => setSearch({ ...search, account: v })}
            placeholder={chartQ.isLoading ? "Loading accounts…" : allBanks ? "All bank accounts" : "Choose an account…"}
            searchPlaceholder="Type a code or name"
          />
          <DatePicker label="From" value={from} onValueChange={(v) => setSearch({ ...search, from: v ?? undefined })} today={accToday()} minDate={earliest} maxDate={asOf} {...(from < start ? { help: "Starts in the previous session; the year-end close shows as one line." } : {})} />
          <DatePicker label="To" value={to} onValueChange={(v) => setSearch({ ...search, to: v ?? undefined })} today={accToday()} minDate={start} maxDate={asOf} />
          <Segmented
            aria-label="Period"
            value={from === start && to === asOf ? "session" : from === monthStart && to === asOf ? "month" : "custom"}
            onChange={(v) => setSearch({ ...search, from: v === "month" ? monthStart : undefined, to: undefined })}
            options={[
              { value: "month", label: "This month" },
              { value: "session", label: "Session" },
              ...(from === start && to === asOf ? [] : from === monthStart && to === asOf ? [] : [{ value: "custom", label: "Custom" }]),
            ]}
          />
        </div>
        {quick}
      </section>

      {!account ? (
        <div className="mtb-card">
          <EmptyState icon="book" title="Choose an account" description="Pick any account to see every voucher that touched it, with the running balance. The cash book and bank books are one click away above." />
        </div>
      ) : q.error && !l && q.error instanceof ApiError && q.error.code === "TOO_MANY_LINES" ? (
        // The server sends at most `accounts.ledgerMaxLines` lines at a time until the ledger is paged (C3).
        <Banner
          tone="warning"
          title="Too many lines to show at once."
          actions={
            from !== monthStart || to !== asOf ? (
              <Button size="sm" onClick={() => setSearch({ ...search, from: monthStart, to: undefined })}>
                Show this month
              </Button>
            ) : undefined
          }
        >
          {errorText(q.error)}
        </Banner>
      ) : q.error && !l ? (
        <LoadError what="The ledger" error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Opening balance", value: l?.opening, hint: `Before ${formatDate(from)}` },
              { label: "Debits", value: l?.totalDebit, hint: plural(l?.lines.filter((x) => x.debit).length ?? 0, "line") },
              { label: "Credits", value: l?.totalCredit, hint: plural(l?.lines.filter((x) => x.credit).length ?? 0, "line") },
              { label: "Closing balance", value: l?.closing, hint: `At ${formatDate(to)}` },
            ].map((c, i) => (
              <div key={c.label} className="mtb-rise" style={slide(i)}>
                <StatCard
                  label={c.label}
                  loading={!l}
                  value={c.value === undefined ? "" : i === 1 || i === 2 ? <AnimatedNumber value={c.value} format={formatRs} /> : <span>{<AnimatedNumber value={Math.abs(c.value)} format={formatRs} />}<span className="acc-side">{c.value > 0 ? "Dr" : c.value < 0 ? "Cr" : ""}</span></span>}
                  foot={c.hint}
                />
              </div>
            ))}
          </div>

          {acc && (
            <Panel
              id="ledger-trend"
              rise={1}
              title={allBanks ? "All bank accounts" : `${acc.code} ${acc.name}`}
              description={
                allBanks ? (
                  <>
                    {(l?.accounts ?? []).map((b) => `${b.code} ${b.name}`).join(", ")} · showing {campusLabel(ctx.campus)} · balances added together
                  </>
                ) : (
                  <>
                    {acc.campus ? `${campusLabel(acc.campus)} only` : `All campuses · showing ${campusLabel(ctx.campus)}`}
                    {acc.control ? ` · Control account (${ACCOUNTS_CONTROL_LABEL[acc.control]})` : ""}
                    {acc.bank ? ` · ${acc.bank.bankName} ${acc.bank.accountNoMasked}` : ""} · normally a {acc.normalSide === "DEBIT" ? "debit" : "credit"} balance
                  </>
                )
              }
              actions={<Segmented aria-label="Show the balance as" value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />}
            >
              {!l ? (
                <Skeleton height={240} />
              ) : view === "chart" ? (
                <AreaChart
                  data={l.trend}
                  value={(d) => Math.max(0, d.balance * normalSign)}
                  axisLabel={(d) => shortDate(d.date)}
                  formatAxis={lakhTick}
                  tooltip={(d) => (
                    <>
                      <div className="mtb-chart-tip-title">
                        {formatWeekday(d.date)} {formatDate(d.date)}
                      </div>
                      <div className="mtb-chart-tip-value">{balText(d.balance)}</div>
                    </>
                  )}
                  describe={(d) => `${formatDate(d.date)}: balance ${balText(d.balance)}`}
                  label={`Balance of ${acc.name} from ${formatDate(from)} to ${formatDate(to)}`}
                  height={240}
                />
              ) : (
                <DataTable
                  rows={[...l.trend].reverse()}
                  rowKey="date"
                  density="dense"
                  maxHeight={280}
                  caption="Balance at the end of each day with movement"
                  columns={[
                    { key: "date", header: "Day", render: (d) => `${formatWeekday(d.date).slice(0, 3)} ${formatDate(d.date)}` },
                    { key: "balance", header: "Balance", align: "right", render: (d) => <Bal value={d.balance} /> },
                  ]}
                />
              )}
            </Panel>
          )}

          <DataTable
            caption={`Ledger of ${acc?.name ?? account}, newest first`}
            columns={columns}
            rows={pageRows}
            rowKey="key"
            loading={!l}
            onRowClick={(r) => setPeek(r.voucherId)}
            rowClassName={() => "mtb-slide-in"}
            toolbar={
              <div className="flex w-full flex-wrap items-center justify-between gap-2 text-small text-ink-muted">
                <span>Newest first. Click a line to see its voucher.</span>
                {l && (
                  <span>
                    Opening {balText(l.opening)} · closing <b className="text-ink">{balText(l.closing)}</b>
                  </span>
                )}
              </div>
            }
            empty={<EmptyState icon="book" title="No movement in these dates" description={`Nothing was posted to ${acc?.name ?? "this account"} between ${formatDate(from)} and ${formatDate(to)}. The balance stayed at ${balText(l?.opening ?? 0)}.`} />}
            footer={l ? { narration: "Totals for the period", debit: formatRs(l.totalDebit), credit: formatRs(l.totalCredit), balance: <Bal value={l.closing} strong /> } : undefined}
            pagination={rows.length > PAGE ? <Pagination page={page} pageSize={PAGE} total={rows.length} onPageChange={setPage} /> : undefined}
          />
        </>
      )}

      <VoucherPeek id={peek} onClose={() => setPeek(null)} />

      {printing && l && acc && (
        <div className="acc-print-only mtb-print-area" aria-hidden="true">
          <article className="acc-doc">
            <DocHead title="ACCOUNT HEAD LEDGER" />
            <div className="acc-doc-dates">
              <span>
                <b>Account :</b>
                {allBanks ? "All bank accounts" : `${acc.code} ${acc.name}`}
              </span>
              <span>
                <b>Date From :</b>
                {formatDate(from)}
                <b>Date To :</b>
                {formatDate(to)}
              </span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 76 }}>Date</th>
                  <th style={{ width: 100 }}>Voucher #</th>
                  <th style={{ width: 80 }}>Manual #</th>
                  {allBanks && <th>Bank account</th>}
                  <th>Description</th>
                  <th className="num" style={{ width: 90, textAlign: "center" }}>
                    Debit
                  </th>
                  <th className="num" style={{ width: 90, textAlign: "center" }}>
                    Credit
                  </th>
                  <th className="num" style={{ width: 100, textAlign: "center" }}>
                    Balance
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="acc-doc-label" colSpan={allBanks ? 5 : 4} style={{ textAlign: "center" }}>
                    OPENING BALANCE
                  </td>
                  <td className="acc-doc-label" />
                  <td className="acc-doc-label" />
                  <td className="acc-doc-label num">{printBal(l.opening)}</td>
                </tr>
                {l.lines.map((r) => (
                  <tr key={r.key}>
                    <td>{formatDate(r.date)}</td>
                    <td>{r.voucherNo}</td>
                    <td>{refOf(r)}</td>
                    {allBanks && <td>{r.accountCode}</td>}
                    <td>
                      {r.narration}
                      {r.description ? ` — ${r.description}` : ""}
                      {r.warehouseHead ? ` (warehouse head: ${r.warehouseHead})` : ""}
                    </td>
                    <td className="num">{printAmt(r.debit ?? 0)}</td>
                    <td className="num">{printAmt(r.credit ?? 0)}</td>
                    <td className="num">{printBal(r.balance)}</td>
                  </tr>
                ))}
                <tr className="acc-doc-total">
                  <td className="acc-doc-label" colSpan={allBanks ? 5 : 4}>
                    Total :
                  </td>
                  <td className="num">{printAmt(l.totalDebit)}</td>
                  <td className="num">{printAmt(l.totalCredit)}</td>
                  <td className="acc-doc-label" />
                </tr>
              </tbody>
            </table>
            <DocFoot />
          </article>
        </div>
      )}
    </AccountsShell>
  );
}
