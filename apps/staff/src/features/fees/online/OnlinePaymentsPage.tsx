// Fees › Online payments (Requirements Revision #01, R4): fees parents pay from home through a bank (Askari bill payment,
// 1Bill) or JazzCash. Each payment makes its own receipt (method Online). Three tabs: the payments, the bank's daily
// settlement files, and the channel settings (super admin). Bank desk (fees.bank) or Fee setup (fees.setup) opens it.
import { feesOnlineQueries, type OnlineChannels } from "@mtb/api";
import { Banner, Tabs, TabPanel } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Page, PageHeader, RequirePermission } from "../../../app/shell/page";
import { useCtx } from "../../../app/session";
import { FeesNav, useCanAny } from "../shared";
import { ChannelsTab } from "./ChannelsTab";
import { PaymentsTab } from "./PaymentsTab";
import { SettlementsTab } from "./SettlementsTab";

export type OnlineTab = "payments" | "settlements" | "channels";

export interface OnlineSearch {
  tab?: OnlineTab;
  /** An imported settlement file to open (its id). */
  file?: number;
}

function OffBanner({ data }: { data: OnlineChannels | undefined }) {
  if (!data) return null;
  const live = data.channels.filter((c) => c.code !== "SIMULATOR" && c.enabled);
  return (
    <>
      {live.length === 0 && (
        <Banner tone="info" title="Online payment is switched off.">
          No bank channel is on yet, so parents can't pay from home. A super admin switches a channel on under Channel settings once the bank's agreement is signed and its keys are on the server.
        </Banner>
      )}
      {data.simulator && (
        <Banner tone="warning" title="The test simulator is on for this server.">
          Parents see a "Test payment" choice that pays without a bank. Its receipts are real records: use it for testing only.
        </Banner>
      )}
    </>
  );
}

export function OnlinePaymentsPage({ search, setSearch }: { search: OnlineSearch; setSearch: (next: OnlineSearch) => void }) {
  const ctx = useCtx();
  const allowed = useCanAny(["fees.bank", "fees.setup"]);
  const channels = useQuery({ ...feesOnlineQueries.channels(ctx), enabled: allowed });
  const tab: OnlineTab = search.tab ?? "payments";
  if (!allowed) return <RequirePermission permission="fees.bank" page="online payments">{null}</RequirePermission>;
  return (
    <Page>
      <PageHeader title="Online payments" />
      <FeesNav />
      <OffBanner data={channels.data} />
      <Tabs
        aria-label="Online payments"
        value={tab}
        onChange={(id) => setSearch({ tab: id as OnlineTab })}
        tabs={[
          { id: "payments", label: "Payments", icon: "receipt" },
          { id: "settlements", label: "Settlement files", icon: "file" },
          { id: "channels", label: "Channel settings", icon: "settings" },
        ]}
      />
      <TabPanel id="payments" active={tab === "payments"}>
        <PaymentsTab channels={channels.data} />
      </TabPanel>
      <TabPanel id="settlements" active={tab === "settlements"}>
        <SettlementsTab channels={channels.data} file={search.file != null ? String(search.file) : undefined} setFile={(file) => setSearch({ tab: "settlements", ...(file ? { file: Number(file) } : {}) })} />
      </TabPanel>
      <TabPanel id="channels" active={tab === "channels"}>
        <ChannelsTab query={channels} />
      </TabPanel>
    </Page>
  );
}
