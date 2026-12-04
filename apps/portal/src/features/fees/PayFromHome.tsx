// "Pay from home" (Requirements Revision #01, R4): the voucher number as the bill number, short steps for each channel
// the school has switched on (Askari internet / mobile banking, the JazzCash app, any bank app through 1Bill), and
// "Pay now" for a checkout channel. After paying, the gateway brings the parent back here (#online-paid) and the
// receipt shows in the list below. Hidden when the server does not offer online payment.
import { API_BASE, ApiError, feesOnlineApi, feesOnlineQueries, type OnlineChannelCode, type PortalPayOnline } from "@mtb/api";
import { Banner, Button, buttonClassName, Icon, Panel } from "@mtb/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { DateL, DateTimeL, Money } from "../../app/format";
import { Ltr, useLang } from "../../app/i18n";

type Key =
  | "title" | "desc" | "billNo" | "billHint" | "amountToday" | "afterDue" | "dueDate" | "payBy" | "payNow" | "testPay" | "testNote"
  | "copy" | "copied" | "off" | "noBill" | "paid" | "review" | "reversed" | "cancelled" | "failed" | "openReceipt" | "how" | "back" | "starting";

const TEXT: Record<"en" | "ur", Record<Key, string>> = {
  en: {
    title: "Pay from home",
    desc: "Pay this voucher from your bank or JazzCash app. The receipt appears here by itself.",
    billNo: "Bill number",
    billHint: "Your bill number is the voucher number.",
    amountToday: "To pay today",
    afterDue: "After the due date: {amount}",
    dueDate: "Due date",
    payBy: "Can be paid until",
    payNow: "Pay now",
    testPay: "Test payment",
    testNote: "Test only: no money moves.",
    copy: "Copy",
    copied: "Copied",
    off: "Paying from home is not available yet. Pay the voucher at the bank or the school office.",
    noBill: "There is no voucher to pay online right now. When the office issues this month's voucher, its number is your bill number.",
    paid: "We received your payment of {amount} through {channel}. Receipt {receipt}.",
    review: "We received {amount} through {channel}, but it did not match the voucher. The school office will check it and contact you.",
    reversed: "The bank reversed your payment of {amount}. The school office will contact you.",
    cancelled: "The payment was cancelled. No money was taken.",
    failed: "The payment could not be started.",
    openReceipt: "Open receipt",
    how: "How to pay",
    back: "Payment received. The receipt is in the list below.",
    starting: "Opening the payment page…",
  },
  ur: {
    title: "گھر بیٹھے فیس ادا کریں",
    desc: "یہ واؤچر اپنے بینک یا جاز کیش ایپ سے ادا کریں۔ رسید خود بخود یہاں آ جائے گی۔",
    billNo: "بل نمبر",
    billHint: "آپ کا بل نمبر واؤچر نمبر ہی ہے۔",
    amountToday: "آج ادا کرنی ہے",
    afterDue: "آخری تاریخ کے بعد: {amount}",
    dueDate: "آخری تاریخ",
    payBy: "ادائیگی کی آخری حد",
    payNow: "ابھی ادا کریں",
    testPay: "آزمائشی ادائیگی",
    testNote: "صرف آزمائش کے لیے: کوئی رقم منتقل نہیں ہوتی۔",
    copy: "کاپی",
    copied: "کاپی ہو گیا",
    off: "گھر بیٹھے ادائیگی ابھی دستیاب نہیں۔ واؤچر بینک یا اسکول کے دفتر میں جمع کروائیں۔",
    noBill: "ابھی آن لائن ادا کرنے کے لیے کوئی واؤچر نہیں۔ جب دفتر اس ماہ کا واؤچر جاری کرے گا تو اس کا نمبر ہی آپ کا بل نمبر ہوگا۔",
    paid: "آپ کی {amount} کی ادائیگی {channel} کے ذریعے موصول ہو گئی۔ رسید {receipt}۔",
    review: "{channel} کے ذریعے {amount} موصول ہوئے، لیکن یہ واؤچر سے میل نہیں کھاتے۔ اسکول کا دفتر جانچ کر آپ سے رابطہ کرے گا۔",
    reversed: "بینک نے آپ کی {amount} کی ادائیگی واپس کر دی۔ اسکول کا دفتر آپ سے رابطہ کرے گا۔",
    cancelled: "ادائیگی منسوخ کر دی گئی۔ کوئی رقم نہیں کٹی۔",
    failed: "ادائیگی شروع نہیں ہو سکی۔",
    openReceipt: "رسید کھولیں",
    how: "ادائیگی کا طریقہ",
    back: "ادائیگی موصول ہو گئی۔ رسید نیچے فہرست میں ہے۔",
    starting: "ادائیگی کا صفحہ کھل رہا ہے…",
  },
};

/** A message with React pieces in its {slots}. */
function fill(text: string, slots: Record<string, ReactNode>): ReactNode {
  return text.split(/(\{[a-z]+\})/).map((part, i) => {
    const m = /^\{([a-z]+)\}$/.exec(part);
    return <Fragment key={i}>{m ? (slots[m[1]!] ?? part) : part}</Fragment>;
  });
}

/** Posts the gateway's signed form, as the gateway expects (a real gateway's page, or the test simulator's). */
function postForm(actionUrl: string, fields: Record<string, string>) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = /^https?:\/\//i.test(actionUrl) ? actionUrl : `${API_BASE}/${actionUrl.replace(/^\/+/, "")}`;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** What the gateway said when it brought the parent back (#online-paid / -review / -cancelled), read once. */
function useReturnTag(): string | null {
  const [tag, setTag] = useState<string | null>(null);
  useEffect(() => {
    const h = window.location.hash.replace(/^#/, "");
    if (h.startsWith("online-")) {
      setTag(h);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, []);
  return tag;
}

function LastPayment({ p, tx }: { p: NonNullable<PortalPayOnline["lastPayment"]>; tx: Record<Key, string> }) {
  const amount = <Money value={p.amount} className="font-semibold tabular-nums" />;
  const channel = <span className="font-medium">{p.channelName}</span>;
  if (p.status === "reversed") return <Banner tone="danger">{fill(tx.reversed, { amount })}</Banner>;
  if (p.status === "mismatch") return <Banner tone="warning">{fill(tx.review, { amount, channel })}</Banner>;
  return (
    <Banner
      tone="success"
      actions={
        p.receiptNo ? (
          <Link to="/fees/receipts/$receiptNo" params={{ receiptNo: p.receiptNo }} className={buttonClassName({ size: "sm" })}>
            {tx.openReceipt}
          </Link>
        ) : undefined
      }
    >
      {fill(tx.paid, { amount, channel, receipt: <Ltr mono>{p.receiptNo ?? ""}</Ltr> })} <DateTimeL value={p.paidAt} />
    </Banner>
  );
}

export function PayFromHome({ grNo, className, dues = true }: { grNo: string; className?: string; /** false when nothing is due: only a recent payment shows */ dues?: boolean }) {
  const { lang } = useLang();
  const tx = TEXT[lang === "ur" ? "ur" : "en"];
  const q = useQuery({ ...feesOnlineQueries.payOnline(grNo), retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 });
  const tag = useReturnTag();
  const [copied, setCopied] = useState(false);
  const start = useMutation({
    mutationFn: (channel: OnlineChannelCode) => feesOnlineApi.checkout(grNo, { channel, returnUrl: window.location.pathname }),
    onSuccess: (c) => postForm(c.actionUrl, c.fields),
  });
  const d = q.data;
  // the server does not offer online payment (an older API, or switched off): nothing to show
  if (!d) return null;
  const bill = d.bill;
  const channels = d.channels;
  if ((channels.length === 0 || !dues) && !d.lastPayment && tag !== "online-paid") return null;
  const copy = () => {
    if (!bill) return;
    void navigator.clipboard?.writeText(bill.voucherNo).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <Panel id="pay-from-home" title={tx.title} description={tx.desc} rise={1} className={className}>
      <div className="grid gap-4">
        {tag === "online-cancelled" && <Banner tone="neutral">{tx.cancelled}</Banner>}
        {tag === "online-paid" && !d.lastPayment && <Banner tone="success">{tx.back}</Banner>}
        {d.lastPayment && <LastPayment p={d.lastPayment} tx={tx} />}
        {!dues ? null : channels.length === 0 ? (
          <p className="m-0 text-small text-ink-muted">{tx.off}</p>
        ) : !bill ? (
          <p className="m-0 text-small text-ink-muted">{tx.noBill}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg bg-surface-sunken p-4">
              <div className="grid gap-1">
                <span className="text-small text-ink-muted">{tx.billNo}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <Ltr mono className="text-title-2 font-semibold tracking-wide text-ink">
                    {bill.voucherNo}
                  </Ltr>
                  <Button size="sm" variant="quiet" icon={copied ? "check" : "copy"} onClick={copy}>
                    {copied ? tx.copied : tx.copy}
                  </Button>
                </span>
                <span className="text-small text-ink-muted">{tx.billHint}</span>
              </div>
              <div className="grid justify-items-end gap-1 text-end">
                <span className="text-small text-ink-muted">{tx.amountToday}</span>
                <Money value={bill.amountNow} className="portal-figure tabular-nums" />
                <span className="text-small text-ink-muted">
                  {tx.dueDate} <DateL value={bill.dueDate} /> · {tx.payBy} <DateL value={bill.validUntil} />
                </span>
                {bill.amountAfter !== bill.amountNow && <span className="text-small text-ink-muted">{fill(tx.afterDue, { amount: <Money value={bill.amountAfter} /> })}</span>}
              </div>
            </div>
            {channels.some((c) => c.payNow) && (
              <div className="flex flex-wrap items-center gap-2">
                {channels
                  .filter((c) => c.payNow)
                  .map((c) => (
                    <Button key={c.code} variant={c.test ? "secondary" : "primary"} size="touch" icon="smartphone" loading={start.isPending && start.variables === c.code} onClick={() => start.mutate(c.code)}>
                      {c.test ? `${tx.testPay}: ${tx.payNow}` : `${tx.payNow} · ${c.name}`}
                    </Button>
                  ))}
                {start.isPending && <span className="text-small text-ink-muted">{tx.starting}</span>}
              </div>
            )}
            {start.error && (
              <Banner tone="danger">
                {tx.failed} {start.error instanceof ApiError ? start.error.message : ""}
              </Banner>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {channels.map((c, i) => (
                <section key={c.code} className="mtb-slide-in grid gap-2 rounded-lg border border-border p-4" style={{ "--i": i } as CSSProperties} aria-label={c.name}>
                  <h3 className="m-0 flex items-center gap-2 font-semibold text-ink">
                    <Icon name={c.kind === "CHECKOUT" ? "smartphone" : "building"} size={18} />
                    {c.test ? tx.testPay : c.name}
                  </h3>
                  <span className="text-caption text-ink-subtle">{tx.how}</span>
                  <ol className="m-0 grid list-decimal gap-1 ps-5 text-small text-ink" lang="en" dir="ltr">
                    {c.steps.map((s, j) => (
                      <li key={j}>{s}</li>
                    ))}
                  </ol>
                  {c.test && <span className="text-small text-ink-muted">{tx.testNote}</span>}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
