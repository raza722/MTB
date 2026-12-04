import type { AccountsMoneyChannel } from "@mtb/api";
import { createFileRoute } from "@tanstack/react-router";
import { MoneySummaryPage, type MoneySummarySearch } from "../../../features/accounts";

const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** /accounts/money-summary — earned, received, receivable, spent, paid, payable and what is left, month by month. */
export const Route = createFileRoute("/_app/accounts/money-summary")({
  validateSearch: (s: Record<string, unknown>): MoneySummarySearch => {
    const out: MoneySummarySearch = {};
    const from = date(s.from);
    if (from) out.from = from;
    const to = date(s.to);
    if (to) out.to = to;
    if (s.channel === "cash" || s.channel === "bank") out.channel = s.channel as AccountsMoneyChannel;
    return out;
  },
  component: function MoneySummaryRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <MoneySummaryPage search={search} setSearch={(next) => void navigate({ resetScroll: false, search: next as never })} />;
  },
});
