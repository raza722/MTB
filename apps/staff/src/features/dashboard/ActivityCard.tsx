import type { DashboardActivity, DashboardActivityKind, DashboardEvent, DashboardSummary } from "@mtb/api";
import { formatDate, formatRs, formatTime, type IsoDate, pakistanDate } from "@mtb/domain";
import { cx, EmptyState, Icon, Skeleton, type IconName } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import { useCan } from "../../app/session";
import { DashCard } from "./DashCard";
import { fromToday, stagger } from "./format";

const KIND: Record<DashboardActivityKind, { icon: IconName; tone: string }> = {
  RECEIPT: { icon: "receipt", tone: "brand" },
  CANCELLATION: { icon: "ban", tone: "danger" },
  ATTENDANCE: { icon: "attendance", tone: "info" },
  CORRECTION: { icon: "edit", tone: "warning" },
  SMS: { icon: "sms", tone: "neutral" },
  ADMISSION: { icon: "admissions", tone: "info" },
  RESULT: { icon: "award", tone: "brand" },
};

function when(at: string, today: IsoDate) {
  const day = pakistanDate(at);
  return day === today ? formatTime(at) : `${fromToday(day, today) === "Yesterday" ? "Yesterday" : formatDate(day)}, ${formatTime(at)}`;
}

function ActivityRow({ a, i, today }: { a: DashboardActivity; i: number; today: IsoDate }) {
  const k = KIND[a.kind];
  const inner = (
    <>
      <span className={cx("mtb-dash-feed-icon", `tone-${k.tone}`)}>
        <Icon name={k.icon} size={16} />
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="line-clamp-2 font-medium text-ink">{a.title}</span>
        <span className="truncate text-small text-ink-muted">
          {a.detail}
          {a.by ? ` · ${a.by}` : ""}
        </span>
      </span>
      <span className="grid justify-items-end gap-0.5 text-right">
        {a.amount !== undefined && <span className="mtb-money font-medium tabular-nums">{formatRs(a.amount)}</span>}
        <time dateTime={a.at} className="whitespace-nowrap text-small text-ink-muted">
          {when(a.at, today)}
        </time>
      </span>
    </>
  );
  return (
    <li className="mtb-slide-in" style={stagger(i + 8)}>
      {a.receiptNo ? (
        <Link to="/fees/receipts/$receiptNo" params={{ receiptNo: a.receiptNo }} className="mtb-dash-feed-row mtb-dash-feed-link">
          {inner}
        </Link>
      ) : (
        <div className="mtb-dash-feed-row">{inner}</div>
      )}
    </li>
  );
}

/** What happened on this campus today and yesterday: receipts, registers, corrections, SMS batches, admissions, results. */
export function ActivityCard({ s, wide }: { s: DashboardSummary | undefined; wide?: boolean }) {
  return (
    <DashCard id="activity" title="Recent activity" description="Today and yesterday, newest first" style={stagger(7)} className={wide ? "xl:col-span-2" : undefined}>
      {!s ? (
        <div className="grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={40} />
          ))}
        </div>
      ) : s.activity.length === 0 ? (
        <EmptyState icon="inbox" title="Nothing yet today" description="Receipts, registers and requests show here as they happen." />
      ) : (
        <ol className={cx("mtb-dash-feed", wide && "mtb-dash-feed-wide")}>
          {s.activity.map((a, i) => (
            <ActivityRow key={a.id} a={a} i={i} today={s.today} />
          ))}
        </ol>
      )}
    </DashCard>
  );
}

const EVENT: Record<DashboardEvent["kind"], { label: string; tone: string }> = {
  HOLIDAY: { label: "Public holiday", tone: "danger" },
  VACATION: { label: "Vacation", tone: "info" },
  EXAM: { label: "Exams", tone: "warning" },
  EVENT: { label: "School event", tone: "brand" },
  OFFDAY: { label: "Off day", tone: "neutral" },
  PREP: { label: "Prep leave", tone: "info" },
  TEST: { label: "Entrance test", tone: "neutral" },
};

/** "04 Dec" */
const dayMonth = (d: IsoDate) => formatDate(d).slice(0, 6).replace("-", " ");

/**
 * Upcoming events, the dashboard's side panel (change request, 03-Dec-2026): what the school calendar holds from today
 * on. Holidays, vacations, exams and events in the calendar's own colours, and entrance test days. Whatever is added
 * in Attendance › Calendar shows here by itself.
 */
export function UpcomingCard({ s }: { s: DashboardSummary | undefined }) {
  const canCalendar = useCan("attendance.view");
  return (
    <DashCard
      id="upcoming"
      title="Upcoming events"
      description="From the school calendar, the next 60 days"
      style={stagger(4)}
      actions={
        canCalendar && (
          <Link to="/attendance/calendar" className="text-small font-medium text-brand-ink underline-offset-2 hover:underline">
            Calendar
          </Link>
        )
      }
    >
      {!s ? (
        <div className="grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={52} />
          ))}
        </div>
      ) : s.upcoming.length === 0 ? (
        <EmptyState icon="calendar" title="Nothing in the next 60 days" description="Holidays, vacations, exams and school events show here once they are on the calendar." />
      ) : (
        <ol className="mtb-dash-upcoming">
          {s.upcoming.map((e, i) => {
            const k = EVENT[e.kind];
            const date = formatDate(e.date);
            const running = e.date < s.today;
            return (
              <li key={e.id} className="mtb-dash-upcoming-row mtb-slide-in" style={stagger(i + 5)}>
                <time dateTime={e.date} className={cx("mtb-dash-date", `tone-${k.tone}`)}>
                  <span className="mtb-dash-date-d">{date.slice(0, 2)}</span>
                  <span className="mtb-dash-date-m">{date.slice(3, 6)}</span>
                </time>
                <span className="grid min-w-0 gap-0.5">
                  <span className="line-clamp-2 font-medium text-ink">{e.title}</span>
                  <span className="line-clamp-2 text-small text-ink-muted">
                    {[k.label, e.to ? `${dayMonth(e.date)} to ${dayMonth(e.to)}` : "", e.detail].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={cx("mtb-dash-when", running && "is-now")}>{running ? "Now" : fromToday(e.date, s.today)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </DashCard>
  );
}
