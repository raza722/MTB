// Accounts › Trial balance (user, 27-Nov-2026: a module page opens the report instead of drawing its own): the report
// acc-trial-balance, opened on this page's dates and level.
import { ReportLinks } from "../reports/links";
import { AccountsShell } from "./shared";

export type TrialDepth = "1" | "2" | "3" | "4" | "5" | "all";
export type TrialView = "balances" | "movement" | "period";

export interface TrialSearch {
  /** Start of the movement columns; the session start when left out. */
  from?: string;
  asOf?: string;
  /** Roll up to this level (1 = classes, 2 = groups, 3 = sub-groups), or every account. */
  depth?: TrialDepth;
  view?: TrialView;
}

export function TrialBalancePage({ search }: { search: TrialSearch; setSearch?: (next: TrialSearch) => void }) {
  const range = search.from && search.asOf ? `${search.from}|${search.asOf}` : undefined;
  const level = search.depth && ["1", "2", "3"].includes(search.depth) ? search.depth : undefined;
  return (
    <AccountsShell title="Trial balance">
      <ReportLinks
        title="Trial balance and ledgers"
        links={[
          { id: "acc-trial-balance", f: { range, level } },
          { id: "acc-ledger", note: "Choose the account in the report." },
          { id: "acc-cash-book" },
          { id: "acc-bank-book" },
          { id: "acc-chart" },
        ]}
      />
    </AccountsShell>
  );
}
