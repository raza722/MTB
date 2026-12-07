import type { AttendanceGroup, DashboardSummary } from "@mtb/api";
import { formatCount, formatPercent } from "@mtb/domain";
import { cx, DataTable, EmptyState, Segmented, Skeleton } from "@mtb/ui";
import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { campusLabel } from "../../app/shell/campus";
import { useCan, useCtx } from "../../app/session";
import { CardLink, DashCard } from "./DashCard";
import { percentOrDash, stagger } from "./format";

/** Half the track, in points either side of the reference: the smallest round step that holds the widest gap. */
const SPANS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];
function spanFor(gap: number): number {
  return SPANS.find((s) => s >= gap) ?? 100;
}

const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

interface ClassBarsProps {
  groups: AttendanceGroup[];
  reference: number;
  /** Under the middle of the track: "Campus 91.7%". */
  referenceLabel: string;
  label: string;
}

/**
 * One row per class (or campus): its attendance today drawn left or right of the campus figure, red below it and green
 * above, with the figure at the end. Hover a row, or focus the chart and use the arrow keys, to read present of marked.
 */
function ClassBars({ groups, reference, referenceLabel, label }: ClassBarsProps) {
  const frame = useRef<HTMLDivElement>(null);
  const rows = useRef<Array<HTMLDivElement | null>>([]);
  const [active, setActive] = useState<number | null>(null);
  const [byKeys, setByKeys] = useState(false);
  const [tipAt, setTipAt] = useState<CSSProperties>({});
  const n = groups.length;
  const span = spanFor(Math.max(0, ...groups.map((g) => Math.abs(g.percent - reference))));
  const longest = Math.max(4, ...groups.map((g) => g.label.length));

  const show = (i: number, keys: boolean) => {
    setByKeys(keys);
    setActive(i);
    const row = rows.current[i];
    const box = frame.current;
    if (!row || !box) return;
    if (keys) row.scrollIntoView({ block: "nearest" });
    const r = row.getBoundingClientRect();
    const f = box.getBoundingClientRect();
    // Under the row in the top half of the chart, over it in the bottom half, so the note stays inside the card.
    setTipAt(r.top - f.top + r.height / 2 < f.height / 2 ? { top: r.bottom - f.top + 4 } : { top: "auto", bottom: f.bottom - r.top + 4 });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const step: Record<string, number> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
    let next: number | undefined;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (step[e.key] !== undefined) next = Math.min(n - 1, Math.max(0, (active ?? -1) + step[e.key]!));
    if (next === undefined) return;
    e.preventDefault();
    show(next, true);
  };

  const g = active !== null ? groups[active] : undefined;

  return (
    <div
      ref={frame}
      className="mtb-chart-frame mtb-dash-bars"
      style={{ "--bars-label": `${longest + 1}ch` } as CSSProperties}
      tabIndex={0}
      role="group"
      aria-roledescription="chart"
      aria-label={`${label}. Use the arrow keys to read each one.`}
      onKeyDown={onKey}
      onFocus={() => active === null && show(0, true)}
      onBlur={() => setActive(null)}
      onPointerLeave={() => setActive(null)}
    >
      {/* A long list of sections scrolls; a note placed for the pointer would be left behind, so it closes. */}
      <div className="mtb-dash-bars-rows" onScroll={() => !byKeys && setActive(null)}>
        {groups.map((k, i) => {
          const d = k.percent - reference;
          const w = Math.min((Math.abs(d) / span) * 50, 50);
          const below = d < 0;
          return (
            <div
              key={k.label}
              ref={(el) => {
                rows.current[i] = el;
              }}
              className={cx("mtb-dash-bars-row", active === i && "is-active")}
              onPointerEnter={() => show(i, false)}
            >
              <span className="mtb-dash-bars-name" title={k.label}>
                {k.label}
              </span>
              <span className="mtb-dash-bars-track" aria-hidden="true">
                <span
                  className={cx("mtb-dash-bars-bar", below ? "is-below" : "is-above")}
                  style={{ left: `${below ? 50 - w : 50}%`, width: `${w}%`, animationDelay: `${180 + i * 40}ms` }}
                />
              </span>
              <span className={cx("mtb-dash-bars-pct", below && "is-below")}>{formatPercent(k.percent)}</span>
            </div>
          );
        })}
      </div>
      <div className="mtb-dash-bars-axis" aria-hidden="true">
        <span />
        <span className="mtb-dash-bars-ticks">
          <span className="mtb-dash-bars-side">−{points(span)}</span>
          <span className="mtb-dash-bars-ref">{referenceLabel}</span>
          <span className="mtb-dash-bars-side">+{points(span)}</span>
        </span>
        <span />
      </div>
      {g && (
        <div className="mtb-chart-tip mtb-dash-bars-tip" style={tipAt}>
          <div className="mtb-chart-tip-title">{g.label}</div>
          <div className="mtb-chart-tip-value">{formatPercent(g.percent)}</div>
          <div className="mtb-chart-tip-row">
            <span>Present</span>
            <span>
              {formatCount(g.attended)} of {formatCount(g.marked)}
            </span>
          </div>
        </div>
      )}
      <div className="mtb-sr-only" aria-live="polite">
        {byKeys && g ? `${g.label}: ${formatPercent(g.percent)}, ${formatCount(g.attended)} of ${formatCount(g.marked)} present` : ""}
      </div>
    </div>
  );
}

/** Today's attendance by class (or by campus), drawn left or right of the campus figure, or as a table. */
export function AttendanceCard({ s }: { s: DashboardSummary | undefined }) {
  const [view, setView] = useState("chart");
  const ctx = useCtx();
  const canAttendance = useCan("attendance.view");
  const all = ctx.campus === "ALL";
  const groups = s?.attendanceGroups ?? [];
  const lowest = groups.reduce<AttendanceGroup | undefined>((a, g) => (!a || g.percent < a.percent ? g : a), undefined);

  return (
    <DashCard
      id="attendance-groups"
      title={all ? "Attendance by campus" : "Attendance by class"}
      description={
        s && lowest ? (
          <>
            Today, against {all ? "all campuses" : campusLabel(ctx.campus)} at {percentOrDash(s.attendance.percent)}. Lowest: {lowest.label} at {formatPercent(lowest.percent)}.
          </>
        ) : (
          "Today"
        )
      }
      style={stagger(7)}
      actions={
        <>
          <Segmented aria-label="Show attendance as" value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
          {canAttendance && <CardLink to="/attendance">Registers</CardLink>}
        </>
      }
    >
      {!s ? (
        <Skeleton height={240} />
      ) : groups.length === 0 || s.attendance.percent === null ? (
        <EmptyState icon="attendance" title="Nothing marked yet today" description={`Classes show here once their registers are submitted.`} />
      ) : view === "chart" ? (
        <ClassBars
          groups={groups}
          reference={s.attendance.percent}
          referenceLabel={`${all ? "All campuses" : "Campus"} ${percentOrDash(s.attendance.percent)}`}
          label={`Attendance today by ${all ? "campus" : "class"}, compared with ${percentOrDash(s.attendance.percent)}`}
        />
      ) : (
        <DataTable
          rows={groups}
          rowKey="label"
          density="dense"
          maxHeight={260}
          caption={`Attendance today by ${all ? "campus" : "class"}`}
          columns={[
            { key: "label", header: all ? "Campus" : "Class", render: (g) => <span className="mtb-cell-primary">{g.label}</span> },
            // Figures have a width, so in a wide card they stay under their headings and the name takes the spare room.
            { key: "present", header: "Present", align: "right", width: 100, render: (g) => formatCount(g.attended) },
            { key: "marked", header: "Marked", align: "right", width: 100, render: (g) => formatCount(g.marked) },
            { key: "pct", header: "Attendance", align: "right", width: 120, render: (g) => formatPercent(g.percent) },
          ]}
        />
      )}
    </DashCard>
  );
}
