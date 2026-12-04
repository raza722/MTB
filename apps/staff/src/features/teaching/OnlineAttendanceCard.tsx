import { ApiError, HR_DAY_LABEL, HR_ONLINE_FLAG_LABEL, HR_ONLINE_REVIEW_LABEL, hrApi, hrDistanceText, hrQueries, newIdempotencyKey, type HrOnlineMarkBrief, type HrOnlineMe } from "@mtb/api";
import { formatLongDate } from "@mtb/domain";
import { Banner, Button, EmptyState, Icon, Panel, Skeleton, StatusBadge, useToast } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { clock, errorText } from "./shared";

/*
 * Requirements Revision #01 (R5): online attendance. The staff member checks in and out here; the time is the server's
 * (never the phone's), and the browser's location is sent when the person allows it. The campus's rules (on/off,
 * distance allowed, location required, check-in hours) are in Staff & payroll > Settings. Accepted marks count on the
 * staff register and in the salary sheet like fingerprint punches.
 */

interface Spot {
  latitude: number;
  longitude: number;
  accuracy: number;
}

type LocationResult = { spot: Spot; problem: null } | { spot: null; problem: string };

/** The browser's location, or why there is none. Never throws. */
function readLocation(): Promise<LocationResult> {
  if (typeof window !== "undefined" && !window.isSecureContext)
    return Promise.resolve({ spot: null, problem: "This connection can't share your location (the app needs a secure https address for that)." });
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve({ spot: null, problem: "This browser can't share your location." });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ spot: { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }, problem: null }),
      (e) =>
        resolve({
          spot: null,
          problem: e.code === e.PERMISSION_DENIED ? "Location is blocked for this site. Allow it in the browser's site settings." : "Your location could not be found. Try again near a window or outside.",
        }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}

/** 17 -> "17 min", 628 -> "10 h 28 min" */
const minutesText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

function dayLine(d: HrOnlineMe): string {
  if (d.onLeave) return `On leave (${d.onLeave})`;
  if (d.closed) return `No attendance today · ${d.closed}`;
  if (!d.dayStatus) return "Not marked yet";
  if (d.dayStatus === "LATE") return `Late by ${minutesText(d.lateMinutes)}${d.timeIn ? ` · in at ${clock(d.timeIn)}` : ""}`;
  if (d.dayStatus === "PRESENT") return `Present${d.timeIn ? ` · in at ${clock(d.timeIn)}` : ""}${d.timeOut ? ` · out at ${clock(d.timeOut)}` : ""}`;
  return HR_DAY_LABEL[d.dayStatus];
}

const SOURCE_TEXT: Record<string, string> = { ONLINE: "from your online check in", DEVICE: "from the fingerprint machine", MANUAL: "marked by the office", LEAVE: "approved leave" };

function MarkTile({ label, m }: { label: string; m: HrOnlineMarkBrief | null }) {
  return (
    <div className="grid content-start gap-1 rounded-md bg-surface-sunken p-3">
      <span className="text-caption text-ink-muted">{label}</span>
      <span className="text-title-2 tabular-nums text-ink">{m ? clock(m.at) : "—"}</span>
      {m && (
        <span className="flex flex-wrap items-center gap-1.5 text-small text-ink-muted">
          {m.review === "OK" ? (
            <StatusBadge status="success">Accepted</StatusBadge>
          ) : (
            <StatusBadge status={m.review === "PENDING" ? "pending" : m.review === "APPROVED" ? "approved" : "rejected"}>{HR_ONLINE_REVIEW_LABEL[m.review]}</StatusBadge>
          )}
          {m.distanceM !== null ? <span>{hrDistanceText(m.distanceM)} from campus</span> : m.flag ? <span>{HR_ONLINE_FLAG_LABEL[m.flag]}</span> : null}
        </span>
      )}
      {m?.reviewNote && <span className="text-small text-ink">Note: {m.reviewNote}</span>}
    </div>
  );
}

/**
 * "My attendance today": check in / check out with the server's time and the browser's location. `hideWhenOff` (the
 * Teaching > Today page) shows nothing when the campus has online attendance off or the sign-in has no staff record.
 */
export function OnlineAttendanceCard({ rise = 0, hideWhenOff = false, showMonth = true }: { rise?: number; hideWhenOff?: boolean; showMonth?: boolean }) {
  const q = useQuery(hrQueries.onlineMe());
  const month = useQuery({ ...hrQueries.myAttendance(), enabled: showMonth && Boolean(q.data?.enabled) });
  const toast = useToast();
  const queryClient = useQueryClient();
  const key = useRef(newIdempotencyKey());
  const [locating, setLocating] = useState<"IN" | "OUT" | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  const mark = useMutation({
    mutationFn: async (kind: "IN" | "OUT") => {
      setLocating(kind);
      const loc = await readLocation();
      setLocating(null);
      setLocationNote(loc.problem);
      return hrApi.onlineMark({ kind, latitude: loc.spot?.latitude ?? null, longitude: loc.spot?.longitude ?? null, accuracy: loc.spot?.accuracy ?? null }, key.current);
    },
    onSuccess: (d, kind) => {
      key.current = newIdempotencyKey();
      queryClient.setQueryData(hrQueries.onlineMe().queryKey, d);
      void queryClient.invalidateQueries({ queryKey: ["hr", "my-attendance"] });
      const m = kind === "IN" ? d.checkIn : d.checkOut;
      toast({
        title: kind === "IN" ? `Checked in at ${m ? clock(m.at) : ""}` : `Checked out at ${m ? clock(m.at) : ""}`,
        message: m?.review === "PENDING" ? `Waiting for the office to review: ${m.flag === "OUTSIDE" ? `${hrDistanceText(m.distanceM)} from campus` : "no location was shared"}.` : "Recorded with the school's time.",
      });
    },
    onError: () => setLocating(null),
  });

  const notLinked = q.error instanceof ApiError && q.error.code === "NOT_LINKED";
  // An API that does not have online attendance yet answers 404 NOT_FOUND: nothing to show on Today.
  const missing = q.error instanceof ApiError && q.error.status === 404 && !notLinked;
  const d = q.data;
  if (hideWhenOff && (notLinked || missing || (d && !d.enabled) || q.isError)) return null;
  if (hideWhenOff && !d) return null;

  if (notLinked)
    return (
      <div className="mtb-card">
        <EmptyState icon="user" title="Not linked to a staff record" description="Your sign-in isn't linked to a staff record, so there is no attendance to mark. Ask the office to link it." />
      </div>
    );
  if (q.isError && !d)
    return (
      <Banner tone="danger" title="Your attendance could not be loaded." actions={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void q.refetch()}>Try again</Button>}>
        {errorText(q.error)}
      </Banner>
    );
  if (!d) return <Skeleton height={180} className="rounded-lg" />;

  const busy = mark.isPending;
  const a = month.data;
  return (
    <Panel
      id="online-attendance"
      rise={rise}
      title="My attendance today"
      description={`${formatLongDate(d.today)} · ${d.campusName}`}
      actions={
        <span className="flex items-center gap-1 text-small text-ink-muted" title="Server time">
          <Icon name="clock" size={16} /> {clock(d.now)}
        </span>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-title-2 text-ink">{dayLine(d)}</span>
          {d.daySource && SOURCE_TEXT[d.daySource] && d.dayStatus && <span className="text-small text-ink-muted">({SOURCE_TEXT[d.daySource]})</span>}
        </div>

        {d.enabled && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <MarkTile label="Check in" m={d.checkIn} />
              <MarkTile label="Check out" m={d.checkOut} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon="check" disabled={!d.canCheckIn || busy} loading={busy && mark.variables === "IN"} loadingLabel={locating === "IN" ? "Finding your location…" : "Checking in…"} onClick={() => mark.mutate("IN")}>
                Check in
              </Button>
              <Button icon="logout" disabled={!d.canCheckOut || busy} loading={busy && mark.variables === "OUT"} loadingLabel={locating === "OUT" ? "Finding your location…" : "Checking out…"} onClick={() => mark.mutate("OUT")}>
                Check out
              </Button>
            </div>
          </>
        )}

        {d.hint && <Banner tone="info">{d.hint}</Banner>}
        {mark.error && (
          <Banner tone="danger" title="Not recorded.">
            {errorText(mark.error)}
          </Banner>
        )}
        {locationNote && !mark.error && <Banner tone="warning">{locationNote}</Banner>}

        {d.enabled && (
          <p className="m-0 flex items-start gap-1.5 text-small text-ink-muted">
            <Icon name="mapPin" size={16} className="mt-0.5 shrink-0" />
            <span>
              The time comes from the school's server. Your location is checked against the campus
              {d.radiusM ? ` (within ${hrDistanceText(d.radiusM)})` : ""};{" "}
              {d.locationRequired ? "without it, or from further away, you can't mark attendance." : "without it, or from further away, the mark waits for the office to approve."}
              {d.checkInFrom && d.checkInTo ? ` Check in is open ${clock(d.checkInFrom)} to ${clock(d.checkInTo)}; late after ${clock(d.lateAfter)}.` : ""}
            </span>
          </p>
        )}
        {showMonth && a && (
          <p className="m-0 text-small text-ink-muted">
            This month so far: {a.present + a.halfDay} present · {a.late} late · {a.absent} absent · {a.leave} on leave · {a.workingDays} working {a.workingDays === 1 ? "day" : "days"}.
          </p>
        )}
      </div>
    </Panel>
  );
}
