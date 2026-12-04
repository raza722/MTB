import { hrApi, hrDistanceText, hrQueries, type HrOnlineSetting } from "@mtb/api";
import { formatDateTime } from "@mtb/domain";
import { Banner, Button, Checkbox, Input, Panel, SidePanel, StatusBadge, Switch, useToast } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useReadOnly } from "../../app/session";
import { errorField, errorText, slide } from "./shared";

/*
 * Staff & payroll > Settings > Online attendance (Requirements Revision #01, R5): per campus, whether staff may check in
 * and out in the staff app, where the campus is, how far away a mark may be, whether location is required, and when
 * check in is open. Changing a campus needs Edit staff records (hr.manage) there.
 */

function OnlineCampusPanel({ c, onClose }: { c: HrOnlineSetting; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(c.enabled);
  const [lat, setLat] = useState(c.latitude === null ? "" : String(c.latitude));
  const [lng, setLng] = useState(c.longitude === null ? "" : String(c.longitude));
  const [radius, setRadius] = useState(String(c.radiusM));
  const [required, setRequired] = useState(c.locationRequired);
  const [from, setFrom] = useState(c.checkInFrom);
  const [to, setTo] = useState(c.checkInTo);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      hrApi.saveOnlineSettings({
        campus: c.campus,
        enabled,
        latitude: lat.trim() === "" ? null : Number(lat),
        longitude: lng.trim() === "" ? null : Number(lng),
        radiusM: Number(radius),
        locationRequired: required,
        checkInFrom: from,
        checkInTo: to,
        rowVer: c.rowVer,
      }),
    onSuccess: (rows) => {
      queryClient.setQueryData(hrQueries.onlineSettings().queryKey, rows);
      void queryClient.invalidateQueries({ queryKey: ["hr"] });
      toast({ title: "Online attendance saved", message: `${c.campusName}: ${enabled ? "on" : "off"}.` });
      onClose();
    },
  });
  const useHere = () => {
    setLocNote(null);
    if (!window.isSecureContext || !navigator.geolocation) {
      setLocNote("This connection can't share a location (the app needs a secure https address). Enter the numbers instead, for example from a map app.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
        setLocNote(`Location taken (accurate to about ${hrDistanceText(Math.round(p.coords.accuracy))}). Do this standing at the campus gate.`);
        setLocating(false);
      },
      () => {
        setLocNote("The location could not be read. Allow location for this site, or enter the numbers.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };
  const f = errorField(save.error);
  return (
    <SidePanel
      open
      onClose={onClose}
      title={`${c.campusName}: online attendance`}
      description="Staff check in and out in the staff app; the time is the server's."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Switch label="Staff may check in and out online" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <p className="-mt-3 m-0 text-small text-ink-muted">Accepted marks count on the staff register and the salary sheet like fingerprint punches. A fingerprint punch and an online mark on the same day count once.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Campus latitude" inputMode="decimal" mono value={lat} onChange={(e) => setLat(e.target.value.replace(/[^\d.-]/g, ""))} placeholder="28.309100" error={f === "latitude" ? errorText(save.error) : undefined} />
          <Input label="Campus longitude" inputMode="decimal" mono value={lng} onChange={(e) => setLng(e.target.value.replace(/[^\d.-]/g, ""))} placeholder="70.129700" />
        </div>
        <Button icon="mapPin" onClick={useHere} loading={locating} loadingLabel="Reading location…" className="justify-self-start">
          Use my location
        </Button>
        {locNote && <p className="-mt-3 m-0 text-small text-ink-muted">{locNote}</p>}
        <Input label="Distance allowed from the campus" suffix="metres" inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value.replace(/\D/g, ""))} help="20 to 5000. A mark further away is outside." error={f === "radiusM" ? errorText(save.error) : undefined} />
        <Checkbox label="Location required" checked={required} onChange={(e) => setRequired(e.target.checked)} />
        <p className="-mt-3 m-0 text-small text-ink-muted">
          {required ? "Without location, or from outside the distance, a mark is refused." : "Without location, or from outside the distance, a mark is kept but counts only after the office approves it (Staff attendance > Online marks)."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Check in opens" mono value={from} onChange={(e) => setFrom(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))} help="hh:mm, 24-hour" error={f === "checkInFrom" ? errorText(save.error) : undefined} />
          <Input label="Check in closes" mono value={to} onChange={(e) => setTo(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))} help="Late after the campus's day start and grace." error={f === "checkInTo" ? errorText(save.error) : undefined} />
        </div>
        {save.error && !["latitude", "radiusM", "checkInFrom", "checkInTo"].includes(f ?? "") && <Banner tone="danger">{errorText(save.error)}</Banner>}
      </div>
    </SidePanel>
  );
}

/** The campuses' online attendance rules (Settings page). Hidden while the API has no online attendance yet. */
export function OnlineAttendanceSettings({ rise }: { rise: number }) {
  const q = useQuery(hrQueries.onlineSettings());
  const readOnly = useReadOnly();
  const [open, setOpen] = useState<HrOnlineSetting | null>(null);
  if (!q.data) return null;
  return (
    <Panel id="online-attendance" title="Online attendance by campus" description="Staff check in and out in the staff app (Teaching > Today, or My attendance), with the server's time and their location." rise={rise}>
      <div className="overflow-x-auto">
        <table className="w-full text-small">
          <thead>
            <tr className="text-left text-ink-muted">
              <th className="py-1.5 pr-3 font-medium">Campus</th>
              <th className="py-1.5 pr-3 font-medium">Online attendance</th>
              <th className="py-1.5 pr-3 font-medium">Campus location</th>
              <th className="py-1.5 pr-3 font-medium">Distance allowed</th>
              <th className="py-1.5 pr-3 font-medium">Location</th>
              <th className="py-1.5 pr-3 font-medium">Check in</th>
              <th className="py-1.5 pr-3 font-medium">Last changed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data.map((c, i) => (
              <tr key={c.campus} className="mtb-slide-in border-t border-border" style={slide(i)}>
                <td className="py-1.5 pr-3 font-medium">{c.campusName}</td>
                <td className="py-1.5 pr-3">{c.enabled ? <StatusBadge status="success">On</StatusBadge> : <StatusBadge status="neutral">Off</StatusBadge>}</td>
                <td className="py-1.5 pr-3 tabular-nums">{c.latitude !== null && c.longitude !== null ? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` : <span className="text-ink-muted">Not set</span>}</td>
                <td className="py-1.5 pr-3">{hrDistanceText(c.radiusM)}</td>
                <td className="py-1.5 pr-3">{c.locationRequired ? "Required" : "Optional (review)"}</td>
                <td className="py-1.5 pr-3 tabular-nums">
                  {c.checkInFrom}–{c.checkInTo}
                </td>
                <td className="py-1.5 pr-3 text-ink-muted">{c.updatedBy && c.updatedAt ? `${c.updatedBy}, ${formatDateTime(c.updatedAt)}` : "—"}</td>
                <td className="py-1.5">
                  {c.canEdit && !readOnly && (
                    <Button size="sm" variant="quiet" icon="edit" onClick={() => setOpen(c)}>
                      Change
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <OnlineCampusPanel c={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}
