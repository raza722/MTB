import { createFileRoute } from "@tanstack/react-router";
import { OnlinePaymentsPage, type OnlineSearch, type OnlineTab } from "../../../features/fees/online/OnlinePaymentsPage";

const TABS: OnlineTab[] = ["payments", "settlements", "channels"];

/** /fees/online — payments parents made from home, the bank's settlement files and the channel settings (Requirements Revision #01, R4). */
export const Route = createFileRoute("/_app/fees/online")({
  validateSearch: (s: Record<string, unknown>): OnlineSearch => ({
    ...(typeof s.tab === "string" && (TABS as string[]).includes(s.tab) ? { tab: s.tab as OnlineTab } : {}),
    ...(typeof s.file === "number" && Number.isInteger(s.file) && s.file > 0 ? { file: s.file } : typeof s.file === "string" && /^\d{1,9}$/.test(s.file) ? { file: Number(s.file) } : {}),
  }),
  component: function OnlineRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    // keep the campus and session of the URL; tab and file are replaced
    return <OnlinePaymentsPage search={search} setSearch={(next) => navigate({ resetScroll: false, search: (prev) => ({ ...prev, tab: next.tab, file: next.file }) })} />;
  },
});
