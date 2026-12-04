import { feesOnlineApi, feesOnlineQueries, type CampusCode, type OnlineChannel, type OnlineChannels } from "@mtb/api";
import { formatDateTime } from "@mtb/domain";
import { Banner, Button, Input, KeyValue, Panel, Select, StatusBadge, Switch, Textarea, useToast } from "@mtb/ui";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { campusLabel } from "../../../app/shell/campus";
import { errorField, errorText, LoadError } from "../shared";

const KIND_TEXT = {
  BILL: "Bank bill payment: the parent pays the voucher number as a bill in the bank's app; the bank asks the school for the amount and tells it when it is paid.",
  CHECKOUT: "Pay now: the parent presses Pay now on the portal and pays on the gateway's own page; the gateway tells the school the result.",
} as const;

const KEY_FIELDS = [
  ["secretEnvKey", "Shared secret / integrity salt"],
  ["userEnvKey", "Merchant ID / API user"],
  ["passwordEnvKey", "Password"],
  ["gatewayUrlEnvKey", "Checkout page URL"],
] as const;

function StateBadge({ c }: { c: OnlineChannel }) {
  if (c.code === "SIMULATOR") return c.switchedOn ? <StatusBadge status="warning">On for testing</StatusBadge> : <StatusBadge status="neutral">Off</StatusBadge>;
  if (!c.enabled) return <StatusBadge status="neutral">Off</StatusBadge>;
  return c.ready ? (
    <StatusBadge status="success" icon="check">
      On
    </StatusBadge>
  ) : (
    <StatusBadge status="warning">On, keys missing</StatusBadge>
  );
}

function ChannelForm({ c, data }: { c: OnlineChannel; data: OnlineChannels }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(c.enabled);
  const [name, setName] = useState(c.name);
  const [steps, setSteps] = useState(c.steps);
  const [keys, setKeys] = useState<Record<string, string>>({
    secretEnvKey: c.secretEnvKey ?? "",
    userEnvKey: c.userEnvKey ?? "",
    passwordEnvKey: c.passwordEnvKey ?? "",
    gatewayUrlEnvKey: c.gatewayUrlEnvKey ?? "",
  });
  const [accounts, setAccounts] = useState<Record<string, string>>(Object.fromEntries(c.accounts.map((a) => [a.campus, a.accountId])));
  const campuses = [...new Set(data.bankAccounts.map((b) => b.campus))];
  const save = useMutation({
    mutationFn: () =>
      feesOnlineApi.saveChannel(c.code, {
        enabled,
        displayName: name,
        steps,
        ...Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.trim()])),
        accounts: Object.entries(accounts)
          .filter(([, v]) => v)
          .map(([campus, accountId]) => ({ campus: campus as CampusCode, accountId })),
        rowVer: c.rowVer,
      }),
    onSuccess: (saved) => {
      toast({ title: `${saved.name} saved`, message: saved.enabled ? "Parents can see it on the portal once its keys are set." : "It is off: parents don't see it." });
      void queryClient.invalidateQueries({ queryKey: feesOnlineQueries.all() });
    },
  });
  const field = errorField(save.error);
  const sim = c.code === "SIMULATOR";
  return (
    <div className="grid gap-4">
      <Switch
        label={sim ? "Switched on by the server's ONLINE_PAY_SIMULATOR setting, not here" : "Switched on: parents can pay through this channel"}
        checked={sim ? c.switchedOn : enabled}
        disabled={sim}
        onChange={(e) => setEnabled(e.target.checked)}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Input label="Name parents see" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} error={field === "displayName" ? errorText(save.error) : undefined} />
        <Textarea label="Steps for parents (one per line)" rows={4} value={steps} onChange={(e) => setSteps(e.target.value)} error={field === "steps" ? errorText(save.error) : undefined} />
      </div>
      {!sim && (
        <div className="grid gap-2">
          <h3 className="m-0 text-caption text-ink-subtle">Keys on the server (names of lines in backend .env; never type a secret here)</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {KEY_FIELDS.filter(([f]) => c.kind === "CHECKOUT" || f !== "gatewayUrlEnvKey").map(([f, label]) => {
              const k = c.keys.find((x) => x.field === f);
              return (
                <Input
                  key={f}
                  label={label}
                  mono
                  value={keys[f] ?? ""}
                  onChange={(e) => setKeys({ ...keys, [f]: e.target.value.toUpperCase() })}
                  help={k ? (k.set ? "Has a value on the server" : "No value on the server yet") : "Not used"}
                  error={field === "keys" ? errorText(save.error) : undefined}
                />
              );
            })}
          </div>
        </div>
      )}
      <div className="grid gap-2">
        <h3 className="m-0 text-caption text-ink-subtle">School account the money settles into</h3>
        {campuses.length === 0 ? (
          <p className="m-0 text-small text-ink-muted">No campus has an active bank account in Accounts yet. Set one up in Accounts, then choose it here.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {campuses.map((campus) => (
              <Select
                key={campus}
                label={campusLabel(campus)}
                value={accounts[campus] ?? ""}
                onChange={(e) => setAccounts({ ...accounts, [campus]: e.target.value })}
                options={[
                  { value: "", label: "Not set" },
                  ...data.bankAccounts.filter((b) => b.campus === campus).map((b) => ({ value: b.id, label: `${b.name} · ${b.bankName}${b.last4 ? ` ••${b.last4}` : ""}` })),
                ]}
              />
            ))}
          </div>
        )}
      </div>
      {save.error && !field && <Banner tone="danger">{errorText(save.error)}</Banner>}
      <div>
        <Button variant="primary" icon="check" loading={save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
      </div>
    </div>
  );
}

function ChannelPanel({ c, data, i }: { c: OnlineChannel; data: OnlineChannels; i: number }) {
  return (
    <Panel id={`channel-${c.code.toLowerCase()}`} title={c.name} description={KIND_TEXT[c.kind]} actions={<StateBadge c={c} />} rise={i}>
      <div className="grid gap-4">
        {c.code !== "SIMULATOR" && c.missing.length > 0 && (
          <Banner tone={c.enabled ? "warning" : "neutral"} title={c.enabled ? "Switched on, but it can't take payments yet." : "Needed before it can be switched on:"}>
            {c.missing.join(", ")}. {c.missing.includes("ONLINE_PAY_PUBLIC_BASE") && "The school's server must be reachable from the internet for this (the owner's decision)."}
          </Banner>
        )}
        {data.canEdit ? (
          <ChannelForm key={c.rowVer} c={c} data={data} />
        ) : (
          <KeyValue
            items={[
              ["Switched on", c.code === "SIMULATOR" ? (c.switchedOn ? "Yes, for testing" : "No") : c.enabled ? "Yes" : "No"],
              ["Name parents see", c.name],
              ["Keys on the server", c.keys.length === 0 ? "None needed" : c.keys.map((k) => `${k.name} (${k.set ? "set" : "not set"})`).join(", ")],
              ["Settles into", c.accounts.length === 0 ? "Not set" : c.accounts.map((a) => `${a.campus}: ${a.bankName}${a.last4 ? ` ••${a.last4}` : ""}`).join(" · ")],
            ]}
          />
        )}
        <details className="text-small">
          <summary className="cursor-pointer text-ink-muted">For the bank's technical team</summary>
          <div className="mt-2 grid gap-1">
            {c.kind === "BILL" ? (
              <>
                <span>
                  Bill inquiry: <code>POST {c.hooks.billInquiry}</code>
                </span>
                <span>
                  Payment: <code>POST {c.hooks.billPayment}</code> · Reversal: <code>POST {c.hooks.reversal}</code>
                </span>
                <span className="text-ink-muted">JSON, signed with headers X-MTB-Timestamp and X-MTB-Signature (HMAC-SHA256 of "timestamp.body" with the shared secret). The bill number is the fee voucher number.</span>
              </>
            ) : (
              <>
                <span>
                  Server notification: <code>POST {c.hooks.notify}</code> · Browser return: <code>POST {c.hooks.return}</code>
                </span>
                <span className="text-ink-muted">JazzCash page-redirection fields (pp_*), checked with pp_SecureHash and the integrity salt.</span>
              </>
            )}
            <span className="text-ink-muted">Paths are under the API's address (for example https://…/api/v1).</span>
          </div>
        </details>
        <p className="m-0 text-small text-ink-muted">
          Last changed {formatDateTime(c.modifiedAt)}
          {c.modifiedBy ? ` by ${c.modifiedBy}` : ""}.
        </p>
      </div>
    </Panel>
  );
}

export function ChannelsTab({ query }: { query: UseQueryResult<OnlineChannels> }) {
  const data = query.data;
  if (query.isError) return <LoadError what="Payment channels" error={query.error} onRetry={() => void query.refetch()} />;
  if (!data) return <div className="h-64 animate-pulse rounded-md bg-surface-sunken" aria-busy="true" />;
  return (
    <div className="grid gap-4">
      {!data.canEdit && (
        <Banner tone="info" title="Only a super admin can change the channels.">
          You can see how each channel is set up.
        </Banner>
      )}
      {data.channels.map((c, i) => (
        <ChannelPanel key={c.code} c={c} data={data} i={i} />
      ))}
    </div>
  );
}
