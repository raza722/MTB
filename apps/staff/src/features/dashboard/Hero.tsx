import type { DashboardSummary } from "@mtb/api";
import { formatCount, formatLongDate, formatSession, plural } from "@mtb/domain";
import { buttonClassName, Crest, cx, Icon, Skeleton, type IconName } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import { campusLabel } from "../../app/shell/campus";
import { useCan, useCtx, useSessionUser } from "../../app/session";
import { firstName, greeting, percentOrDash, stagger } from "./format";

type GlanceTone = "brand" | "info" | "warning";

interface GlanceItem {
  key: string;
  icon: IconName;
  tone: GlanceTone;
  title: string;
  sub: string;
  /** Where the row leads; a plain row when the user cannot open that screen. */
  link?: { to: string; hash?: string };
}

/** One row of "At a glance": a tinted icon, the figure in bold and a line under it. */
function Glance({ g, i }: { g: GlanceItem; i: number }) {
  const body = (
    <>
      <span className={cx("mtb-dash-glance-icon", `tone-${g.tone}`)} aria-hidden="true">
        <Icon name={g.icon} size={18} />
      </span>
      <span className="grid min-w-0">
        <span className="mtb-dash-glance-title">{g.title}</span>
        <span className="mtb-dash-glance-sub">{g.sub}</span>
      </span>
    </>
  );
  return (
    <li className="mtb-rise" style={stagger(i + 2)}>
      {g.link ? (
        <Link to={g.link.to} {...(g.link.hash ? { hash: g.link.hash } : {})} className="mtb-dash-glance">
          {body}
        </Link>
      ) : (
        <div className="mtb-dash-glance">{body}</div>
      )}
    </li>
  );
}

/**
 * The school crest in its round halo beside the greeting, today's attendance in one sentence, Collect fee, and the
 * "At a glance" column (admissions, SMS, approvals: each only where the user holds the right). No fee figures and no
 * staff line since the change request of 03-Dec-2026: staff attendance is a card of its own. The crest took the place
 * of the "Find a student" button (user's choice, 19-Nov-2026: design option A); search stays in the top bar and on Ctrl+K.
 */
export function Hero({ s, approvals }: { s: DashboardSummary | undefined; approvals: number | undefined }) {
  const user = useSessionUser();
  const ctx = useCtx();
  const canCollect = useCan("fees.collect");
  const canAdmissions = useCan("admissions.view");
  const canSms = useCan("sms.view");
  const canApprove = useCan("approvals.decide");
  const percent = s?.attendance.percent ?? null;
  const delta = s?.attendance.deltaPts ?? null;

  const glances: GlanceItem[] = [];
  if (s) {
    // The summary carries the Admissions page's own header figures (ADMITTED this session, admitted on or after today
    // - 6), so no second request for the pipeline (audit, 07-Dec-2026).
    if (canAdmissions && s.admissions) {
      glances.push({
        key: "admissions",
        icon: "admissions",
        tone: "brand",
        title: `${formatCount(s.admissions.session)} admitted through Admissions`,
        sub: `+${formatCount(s.admissions.week)} this week`,
        link: { to: "/admissions" },
      });
    }
    if (s.sms) {
      glances.push({
        key: "sms",
        icon: "sms",
        tone: "info",
        title: `${formatCount(s.sms.delivered)} SMS delivered`,
        // "Held", as the SMS pages call messages waiting in the outbox (audit, 07-Dec-2026).
        sub: `${formatCount(s.sms.failed)} failed · ${formatCount(s.sms.queued)} held`,
        ...(canSms ? { link: { to: "/sms" } } : {}),
      });
    }
    if (canApprove && approvals !== undefined) {
      // The queue is on this page ("Pending approvals"): the row scrolls to it. It holds attendance corrections, receipt
      // cancellations and charge cancellations, hence "Attendance and fees".
      glances.push({ key: "approvals", icon: "checkCircle", tone: "warning", title: `${plural(approvals, "approval")} waiting`, sub: "Attendance and fees", link: { to: "/dashboard", hash: "approvals" } });
    }
  }
  // The column only stands when it has something to say (or while the figures load).
  const showGlances = !s || glances.length > 0;

  return (
    <section className="mtb-dash-hero mtb-rise" aria-labelledby="dash-greeting">
      <div className="mtb-dash-intro">
        <div className="mtb-dash-crest" aria-hidden="true">
          <Crest size={88} className="mtb-dash-crest-img" />
        </div>
        <div className="mtb-dash-greet">
          <p className="mtb-dash-meta">
            <span className="mtb-dash-live" aria-hidden="true" />
            <span>Dashboard</span>
            <span aria-hidden="true">·</span>
            {s && (
              <>
                <span>{formatLongDate(s.today)}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{campusLabel(ctx.campus)}</span>
            <span aria-hidden="true">·</span>
            <span>Session {formatSession(ctx.session)}</span>
          </p>
          <h1 id="dash-greeting" className="mtb-dash-hello">
            {greeting()}, {user ? firstName(user.name) : ""}
          </h1>
          <p className="mtb-dash-lede">
            {s ? (
              s.attendance.dayOff ? (
                `No school today: ${s.attendance.dayOff}.`
              ) : percent === null ? (
                "No attendance marked yet today."
              ) : (
                <>
                  Attendance is <strong>{percentOrDash(percent)}</strong>
                  {delta === null ? "." : delta === 0 ? ", the same as yesterday." : `, ${delta > 0 ? "up" : "down"} ${Math.abs(delta)} points on yesterday.`}
                </>
              )
            ) : (
              <Skeleton width="80%" />
            )}
          </p>
          {canCollect && ctx.campus !== "ALL" && (
            <div className="mtb-dash-cta">
              <Link to="/fees/counter" className={buttonClassName({ variant: "primary" })}>
                <Icon name="fees" size={16} />
                Collect fee
              </Link>
            </div>
          )}
        </div>
      </div>
      {showGlances && (
        <div className="mtb-dash-glances">
          <h2 id="dash-glance-title" className="mtb-dash-glances-title">
            At a glance
          </h2>
          <ul aria-labelledby="dash-glance-title" aria-busy={!s || undefined}>
            {s
              ? glances.map((g, i) => <Glance key={g.key} g={g} i={i} />)
              : [0, 1, 2].map((i) => (
                  <li key={i} className="mtb-dash-glance">
                    <Skeleton width={34} height={34} />
                    <span className="grid flex-1 gap-1">
                      <Skeleton width="70%" />
                      <Skeleton width="45%" />
                    </span>
                  </li>
                ))}
          </ul>
        </div>
      )}
    </section>
  );
}
