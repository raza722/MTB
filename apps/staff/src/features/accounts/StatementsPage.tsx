// Accounts › Statements (user, 27-Nov-2026: a module page opens the report instead of drawing its own). The income and
// expenditure account and the balance sheet are the reports acc-ie-statement and acc-balance-sheet. Requirements revision
// #01 (R2b, 30-Nov-2026): the income and expenditure account is the school's profit and loss, named so here.
import { ReportLinks } from "../reports/links";
import { AccountsShell } from "./shared";

export interface StatementsSearch {
  view?: "ie" | "bs";
  from?: string;
  to?: string;
  asOf?: string;
}

export function StatementsPage({ search }: { search: StatementsSearch; setSearch?: (next: StatementsSearch) => void }) {
  const range = search.from && search.to ? `${search.from}|${search.to}` : undefined;
  return (
    <AccountsShell title="Financial statements">
      <ReportLinks
        title="Financial statements"
        links={[
          { id: "acc-ie-statement", f: { range }, title: "Income and expenditure account (profit & loss)", description: "Income and expenditure between two dates, group by group and account by account, with the surplus or deficit." },
          { id: "acc-ie-statement", f: { range, show: "months" }, title: "Profit & loss by month", description: "Income, expenditure and surplus of each month between two dates." },
          { id: "acc-money-summary", f: { range }, title: "Money summary", description: "Fees earned, received and receivable; expenses spent, paid and payable; what is left. Month by month." },
          { id: "acc-balance-sheet", f: { asOf: search.asOf } },
          { id: "acc-income-expenditure" },
          { id: "acc-trial-balance" },
        ]}
      />
    </AccountsShell>
  );
}
