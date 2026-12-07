import type { DashboardSummary } from "@mtb/api";
import { formatCount } from "@mtb/domain";
import { AnimatedNumber, cx, Skeleton } from "@mtb/ui";
import type { ReactNode } from "react";
import { useCan } from "../../app/session";
import { CardLink, DashCard } from "./DashCard";
import { percentOrDash, stagger } from "./format";

type Tone = "success" | "danger" | "warning" | "neutral";

/** One share of the roll, drawn as a slice of the bar under the three figures. */
interface Part {
  key: string;
  label: string;
  value: number;
  tone: Tone;
}

interface HeadcountProps {
  id: string;
  title: string;
  description: ReactNode;
  /** The label over the first figure: "Total students" or "Total staff". */
  totalLabel: string;
  total: number;
  present: number;
  absent: number;
  /** The whole roll in slices, in the order drawn: present, absent, on leave, not marked. */
  parts: Part[];
  foot: ReactNode;
  link?: { to: string; label: string } | undefined;
  i: number;
}

function Figure({ label, value, tone }: { label: string; value: number; tone?: Tone }) {
  return (
    <div className={cx("mtb-dash-count", tone && `tone-${tone}`)}>
      <dt>{label}</dt>
      <dd>
        <AnimatedNumber value={value} format={formatCount} />
      </dd>
    </div>
  );
}

/**
 * Total, present today and absent today for students or staff, with the whole roll as one bar underneath (present,
 * absent, on leave, not marked yet), its key, and a line on what is left.
 */
function Headcount({ id, title, description, totalLabel, total, present, absent, parts, foot, link, i }: HeadcountProps) {
  const shown = parts.filter((p) => p.value > 0);
  const sum = shown.reduce((a, p) => a + p.value, 0);
  return (
    <DashCard id={id} title={title} description={description} style={stagger(i)} actions={link && <CardLink to={link.to}>{link.label}</CardLink>}>
      <dl className="mtb-dash-counts">
        <Figure label={totalLabel} value={total} />
        <Figure label="Present today" value={present} tone="success" />
        <Figure label="Absent today" value={absent} tone="danger" />
      </dl>
      <div className="mtb-dash-split" role="img" aria-label={shown.length ? parts.map((p) => `${p.label} ${formatCount(p.value)}`).join(", ") : "Nobody on roll today"}>
        {shown.map((p) => (
          <span key={p.key} className={`tone-${p.tone}`} style={{ flexGrow: p.value / sum }} title={`${p.label}: ${formatCount(p.value)}`} />
        ))}
      </div>
      {/* The key names every share of the bar with its count; the bar itself is one picture for a screen reader. */}
      <ul className="mtb-dash-key" aria-hidden="true">
        {parts.map((p) => (
          <li key={p.key}>
            <span className={cx("mtb-dash-dot", `tone-${p.tone}`)} />
            {p.label} {formatCount(p.value)}
          </li>
        ))}
      </ul>
      <p className="mtb-dash-split-foot">{foot}</p>
    </DashCard>
  );
}

function Loading({ id, title, i }: { id: string; title: string; i: number }) {
  return (
    <DashCard id={id} title={title} description="Today" style={stagger(i)}>
      <div className="mtb-dash-counts" aria-busy="true">
        {[0, 1, 2].map((k) => (
          <Skeleton key={k} height={68} />
        ))}
      </div>
      <Skeleton height={10} className="mt-[14px]" />
      <Skeleton width="60%" height={12} className="mt-2" />
    </DashCard>
  );
}

/** "12 on leave · 30 not marked yet", leaving out the parts that are zero. */
function footText(items: Array<[number, string]>, none: string): string {
  const said = items.filter(([n]) => n > 0).map(([n, what]) => `${formatCount(n)} ${what}`);
  return said.length ? said.join(" · ") : none;
}

/**
 * Today's attendance in two cards, students and staff: total, present today and absent today (change request,
 * 03-Dec-2026). They took the place of the fee tiles. Everyone who sees the dashboard sees both; the links open the
 * registers and the staff attendance screen for those who have them.
 */
export function AttendanceToday({ s }: { s: DashboardSummary | undefined }) {
  const canAttendance = useCan("attendance.view");
  const canStaff = useCan("hr.view");

  if (!s) {
    return (
      <div className="mtb-dash-att">
        <Loading id="att-students" title="Student attendance" i={2} />
        <Loading id="att-staff" title="Staff attendance" i={3} />
      </div>
    );
  }

  const a = s.attendance;
  const st = s.staff;
  const studentsLine = a.dayOff
    ? `No school today: ${a.dayOff}`
    : a.total === 0
      ? "No register marked yet today"
      : `${percentOrDash(a.percent)} of those marked are present`;
  const staffMarked = st.present + st.absent > 0;
  const staffLine = st.total === 0 ? "Nobody is on roll today" : staffMarked ? `${percentOrDash(st.total > 0 ? (st.present / st.total) * 100 : null)} of the roll are in today` : "Not marked yet today";

  return (
    <div className="mtb-dash-att">
      <Headcount
        id="att-students"
        title="Student attendance"
        description={studentsLine}
        totalLabel="Total students"
        total={a.students}
        present={a.present}
        absent={a.absent}
        parts={[
          { key: "present", label: "Present", value: a.present, tone: "success" },
          { key: "absent", label: "Absent", value: a.absent, tone: "danger" },
          { key: "leave", label: "On leave", value: a.onLeave, tone: "warning" },
          { key: "none", label: "Not marked yet", value: a.notMarked, tone: "neutral" },
        ]}
        foot={footText(
          [
            [a.onLeave, "on leave"],
            [a.notMarked, "not marked yet"],
          ],
          a.students > 0 ? "Every student on roll is marked." : "No students on roll today.",
        )}
        link={canAttendance ? { to: "/attendance", label: "Registers" } : undefined}
        i={2}
      />
      <Headcount
        id="att-staff"
        title="Staff attendance"
        description={staffLine}
        totalLabel="Total staff"
        total={st.total}
        present={st.present}
        absent={st.absent}
        parts={[
          { key: "present", label: "Present", value: st.present, tone: "success" },
          { key: "absent", label: "Absent", value: st.absent, tone: "danger" },
          { key: "leave", label: "On leave", value: st.onLeave, tone: "warning" },
          { key: "none", label: "Not marked yet", value: st.notMarked, tone: "neutral" },
        ]}
        foot={footText(
          [
            [st.late, "came late"],
            [st.onLeave, "on leave"],
            [st.notMarked, "not marked yet"],
          ],
          st.total > 0 ? "Everyone on roll is marked." : "No staff on roll today.",
        )}
        link={canStaff ? { to: "/hr/attendance", label: "Staff attendance" } : undefined}
        i={3}
      />
    </div>
  );
}
