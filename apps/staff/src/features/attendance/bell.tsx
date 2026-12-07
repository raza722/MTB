import { attendanceApi, attendanceQueries } from "@mtb/api";
import { Icon, MenuLabel, MenuSeparator } from "@mtb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { DropdownMenu } from "radix-ui";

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
  // Two lines a notice (title, then what and for whom), so the item grows with its text instead of the menu's one-line
  // 36px row; one not opened yet has its title in bold and a dot at the right.
  return (
    <>
      <MenuSeparator />
      <MenuLabel>School calendar</MenuLabel>
      {list.map((n) => (
        <DropdownMenu.Item
          key={n.id}
          className="mtb-menu-item h-auto w-[21.75rem] max-w-[calc(100vw-2.5rem)] items-start gap-2.5 px-2.5 py-2"
          onSelect={() => {
            if (!n.read) void attendanceApi.readCalendarNotices([n.id]).then(() => queryClient.invalidateQueries({ queryKey: attendanceQueries.calendarNotices().queryKey }));
            if (canOpen) void navigate({ to: "/attendance/calendar" } as never);
          }}
        >
          <Icon name="calendar" size={16} className="mt-0.5 flex-none" />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className={n.read ? "font-normal" : "font-semibold"}>{n.title}</span>
            <span className="text-small text-ink-muted">{n.body}</span>
          </span>
          {!n.read && (
            <>
              <span className="ml-auto mt-[7px] size-2 flex-none rounded-full bg-brand" aria-hidden="true" />
              <span className="sr-only">Not opened</span>
            </>
          )}
        </DropdownMenu.Item>
      ))}
    </>
  );
}

/** True while the bell lists calendar items, read or not (false when `enabled` is false): the menu is not empty then. */
export function useCalendarNoticesListed(enabled: boolean): boolean {
  const q = useQuery({ ...attendanceQueries.calendarNotices(), enabled });
  return enabled && (q.data ?? []).length > 0;
}

/** Calendar notices not opened yet, for the bell's badge (0 when `enabled` is false). */
export function useCalendarNoticeCount(enabled: boolean): number {
  const q = useQuery({ ...attendanceQueries.calendarNotices(), enabled });
  return enabled ? (q.data ?? []).filter((n) => !n.read).length : 0;
}
