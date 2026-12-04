import { attendanceApi, attendanceQueries } from "@mtb/api";
import { MenuItem, MenuLabel } from "@mtb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

/**
 * The bell's calendar items (change request 03-Dec-2026, Module 04): entries of the school calendar that start within
 * two days ("In 2 days: Iqbal Day", "Tomorrow: …", "Today: …"), at the campuses where the reader has the dashboard or
 * the attendance screens. Nothing is sent: the server works them out from the calendar on each read, and only keeps
 * which ones the reader has opened. Kept apart from the attendance pages so the shell does not load their styles.
 */
export function CalendarNoticeItems({ enabled, canOpen }: { enabled: boolean; /** May open Attendance › School calendar. */ canOpen: boolean }) {
  const q = useQuery({ ...attendanceQueries.calendarNotices(), enabled });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const list = (q.data ?? []).slice(0, 6);
  if (!enabled || !list.length) return null;
  return (
    <>
      <MenuLabel>School calendar</MenuLabel>
      {list.map((n) => (
        <MenuItem
          key={n.id}
          icon="calendar"
          onSelect={() => {
            if (!n.read) void attendanceApi.readCalendarNotices([n.id]).then(() => queryClient.invalidateQueries({ queryKey: attendanceQueries.calendarNotices().queryKey }));
            if (canOpen) void navigate({ to: "/attendance/calendar" } as never);
          }}
        >
          <span className="grid min-w-0 gap-0.5 py-0.5">
            {n.read ? <span>{n.title}</span> : <b>{n.title}</b>}
            <span className="text-small text-ink-muted">{n.body}</span>
          </span>
        </MenuItem>
      ))}
    </>
  );
}

/** Calendar notices not opened yet, for the bell's badge (0 when `enabled` is false). */
export function useCalendarNoticeCount(enabled: boolean): number {
  const q = useQuery({ ...attendanceQueries.calendarNotices(), enabled });
  return enabled ? (q.data ?? []).filter((n) => !n.read).length : 0;
}
