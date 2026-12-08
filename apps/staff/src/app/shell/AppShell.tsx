import { authApi, CURRENT_SESSION, dashboardQueries, metaQueries, newIdempotencyKey, notificationsQueries, smsStatusApi, smsStatusQueries, teacherQueries, type CampusScope, type SessionInfo } from "@mtb/api";
import { formatCount, formatDateTime, formatSession, plural } from "@mtb/domain";
import { Avatar, Banner, Button, buttonClassName, cx, Icon, IconButton, Menu, MenuItem, MenuLabel, MenuSeparator, NavDrawer, PHONE_QUERY, Tooltip, useMediaQuery, useToast, WIDE_QUERY, Crest } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Fragment, lazy, Suspense, useRef, useState, type ReactNode } from "react";
import { ReportNotificationItems, useReportNotificationCount } from "../../features/reports/bell";
import { CalendarNoticeItems, useCalendarNoticeCount, useCalendarNoticesListed } from "../../features/attendance/bell";
import { useAppearance } from "../appearance";
import { campusesFor, canTeach, useCan, useCanGroupWide, useCtx, useReadOnly, useRoleLabel, useSessionStatus, useSessionUser, useSetCtx, type SessionStatus } from "../session";
import { campusLabel } from "./campus";
import { GlobalSearch, SearchTrigger } from "./GlobalSearch";
import { hasNoAccess, NoAccess } from "./NoAccess";
import { isActive, useNavItems, type NavItem } from "./nav";
import { RouteProgress } from "./route-states";

// Presenter's panel: only loaded in mock mode, so it never ships with the real app.
const DemoControls = lazy(() => import("./DemoControls"));


function readCollapsed(): boolean {
  try {
    return localStorage.getItem("mtb.sidebar") === "collapsed";
  } catch {
    return false;
  }
}

/**
 * One menu entry. `rail` shows the icon only (a tooltip names it); `drawer` is the phone menu, where the current page
 * is marked by its own tinted background because there is no sliding indicator there.
 */
function NavLink({ item, mode, active, onNavigate }: { item: NavItem; mode: "full" | "rail" | "drawer"; active: boolean; onNavigate?: () => void }) {
  const rail = mode === "rail";
  const link = (
    <Link
      to={item.to}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cx(
        "mtb-nav-link relative z-[1] flex h-10 items-center gap-3 rounded-md px-3 font-medium no-underline",
        active ? "text-brand-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink",
        mode === "drawer" && "h-11",
        mode === "drawer" && active && "bg-brand-tint",
        rail && "justify-center px-0",
      )}
    >
      <Icon name={item.icon} size={20} className="mtb-nav-icon" />
      {!rail && <span>{item.label}</span>}
      {rail && <span className="mtb-sr-only">{item.label}</span>}
    </Link>
  );
  return rail ? (
    <Tooltip content={item.label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}


/**
 * "Back to Students" above every page under a menu entry (a tab, a record, a report): the way to the module's main page
 * that the browser's Back is not (user, 27-Nov-2026). Nothing on the main page itself. The entry is the menu entry the
 * page sits under, the longest match first (/teaching/registers/9-A goes back to Registers, not Today).
 */
function ModuleBack() {
  const path = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "");
  const items = useNavItems();
  // Fees has no page of its own: /fees opens the role's start tab (FeesIndex), so the way back goes there and the start
  // tab itself shows none
  const collect = useCan("fees.collect");
  const feeReports = useCan("fees.reports");
  const bankDesk = useCan("fees.bank");
  const feesHome = collect ? "/fees/counter" : bankDesk ? "/fees/bank-desk" : feeReports ? "/fees/reports" : "/fees/vouchers";
  const item = items.filter((n) => path.startsWith(`${n.match}/`)).sort((a, b) => b.match.length - a.match.length)[0];
  if (!item) return null;
  const to = item.to === "/fees" ? feesHome : item.to;
  if (path === to) return null;
  return (
    <Link to={to as never} className={buttonClassName({ variant: "quiet", size: "sm", className: "mtb-no-print -mb-1 -ml-2 justify-self-start" })}>
      <Icon name="arrowLeft" size={16} />
      Back to {item.label}
    </Link>
  );
}

/**
 * Group headings, only when the menu mixes the Teaching items with office pages: "Teaching" before the first teaching
 * item and "Office" before the first office page after them. Each heading is 24px plus the 4px gap.
 */
const HEADING_STEP = 28;
function navHeadings(items: NavItem[]): Map<number, string> {
  const out = new Map<number, string>();
  const teaching = items.some((n) => n.group === "teaching");
  const office = items.some((n) => n.group !== "teaching" && n.to !== "/settings" && n.to !== "/dashboard");
  if (!teaching || !office) return out;
  const first = items.findIndex((n) => n.group === "teaching");
  out.set(first, "Teaching");
  const after = items.findIndex((n, i) => i > first && n.group !== "teaching");
  if (after >= 0) out.set(after, "Office");
  return out;
}

function NavHeading({ label, rail }: { label: string; rail: boolean }) {
  return rail ? (
    <div className="grid h-6 place-items-center" role="presentation">
      <span className="h-px w-8 bg-border" />
    </div>
  ) : (
    <div className="flex h-6 items-end px-3 text-caption font-semibold tracking-wide text-ink-subtle uppercase">{label}</div>
  );
}

/**
 * The sidebar, from tablets up (phones use the menu drawer). Below 1024px it is always the icon rail so the page keeps
 * its width; from 1024px it follows the user's choice (full, or collapsed to the rail).
 */
function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const items = useNavItems();
  const wide = useMediaQuery(WIDE_QUERY);
  const rail = collapsed || !wide;
  // The active highlight is one element that slides to the current item (40px rows, 4px apart, plus any headings above it).
  const activeIndex = items.findIndex((n) => isActive(path, n));
  const headings = navHeadings(items);
  const headingsAbove = [...headings.keys()].filter((i) => i <= activeIndex).length;
  return (
    <aside className={cx("sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface-raised md:flex", rail ? "w-16" : "w-60")} aria-label="Main">
      <div className={cx("flex h-12 items-center border-b border-border", rail ? "justify-center" : "justify-between px-4")}>
        {!rail && (
          <span className="flex items-center gap-2">
            <Crest size={30} />
            <span className="text-title-1">MTB</span>
          </span>
        )}
        {wide ? (
          <IconButton icon={rail ? "chevronRight" : "chevronLeft"} label={rail ? "Expand sidebar" : "Collapse sidebar"} size="sm" onClick={onToggle} />
        ) : (
          <Crest size={30} />
        )}
      </div>
      <nav className="relative grid flex-1 content-start gap-1 overflow-y-auto p-2">
        {activeIndex >= 0 && <span className="mtb-nav-indicator" style={{ transform: `translateY(${activeIndex * 44 + headingsAbove * HEADING_STEP}px)` }} aria-hidden="true" />}
        {items.map((item, i) => (
          <Fragment key={item.to}>
            {headings.has(i) && <NavHeading label={headings.get(i)!} rail={rail} />}
            <NavLink item={item} mode={rail ? "rail" : "full"} active={isActive(path, item)} />
          </Fragment>
        ))}
      </nav>
    </aside>
  );
}

/** The phone menu: campus and session first (the top bar has no room for both), then every page the role can open. */
function MobileNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const items = useNavItems();
  const headings = navHeadings(items);
  const user = useSessionUser();
  const role = useRoleLabel();
  return (
    <NavDrawer
      open={open}
      onClose={onClose}
      title="Main menu"
      header={
        <span className="flex items-center gap-2">
          <Crest size={30} />
          <span className="text-title-1">MTB</span>
        </span>
      }
      footer={
        user && (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={user.name.replace(/^(Mrs|Mr|Ms)\s+/, "")} size="sm" />
            <div className="grid min-w-0 leading-tight">
              <span className="truncate font-medium text-ink">{user.name}</span>
              <span className="truncate text-small text-ink-muted">{role}</span>
            </div>
          </div>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 pb-3">
        <CampusSwitcher />
        <SessionSwitcher />
      </div>
      <nav className="grid content-start gap-1 p-2" aria-label="Main">
        {items.map((item, i) => (
          <Fragment key={item.to}>
            {headings.has(i) && <NavHeading label={headings.get(i)!} rail={false} />}
            <NavLink item={item} mode="drawer" active={isActive(path, item)} onNavigate={onClose} />
          </Fragment>
        ))}
      </nav>
    </NavDrawer>
  );
}

function CampusSwitcher() {
  const user = useSessionUser();
  const { campus } = useCtx();
  const setCtx = useSetCtx();
  const options = campusesFor(user);
  // On a phone the name shortens with an ellipsis rather than pushing the bell and account menu off the screen.
  const pill = (
    <span className="inline-flex h-8 min-w-0 max-w-[11rem] items-center gap-2 whitespace-nowrap rounded-full bg-brand-tint px-3 font-medium text-brand-ink sm:max-w-none">
      <Icon name="building" size={16} className="shrink-0" />
      <span className="truncate">{campusLabel(campus)}</span>
      {options.length > 1 && <Icon name="chevronDown" size={16} className="shrink-0" />}
    </span>
  );
  if (options.length <= 1) return pill;
  return (
    <Menu
      label="Campus"
      trigger={
        <button type="button" className="min-w-0 rounded-full" aria-label={`Campus: ${campusLabel(campus)}. Change campus`}>
          {pill}
        </button>
      }
    >
      <MenuLabel>Campus</MenuLabel>
      {options.map((c: CampusScope) => (
        <MenuItem key={c} checked={c === campus} onSelect={() => setCtx({ campus: c })}>
          {campusLabel(c)}
        </MenuItem>
      ))}
    </Menu>
  );
}

const SESSION_STATUS_TEXT: Record<SessionStatus, string> = { CURRENT: "current", PLANNED: "planned", ENDED: "ended, read-only", CLOSED: "closed" };

/** Sessions from Setup → Sessions: planned and current first, then ended; closed years under "Older sessions". */
function SessionSwitcher() {
  const { session } = useCtx();
  const setCtx = useSetCtx();
  const status = useSessionStatus();
  const q = useQuery(metaQueries.sessions());
  const fallback: SessionInfo[] = [
    { startYear: CURRENT_SESSION, label: formatSession(CURRENT_SESSION), current: true, status: "CURRENT" },
    { startYear: CURRENT_SESSION - 1, label: formatSession(CURRENT_SESSION - 1), current: false, status: "ENDED" },
  ];
  const list = q.data ?? fallback;
  const recent = list.filter((s) => s.status !== "CLOSED");
  const older = list.filter((s) => s.status === "CLOSED");
  const item = (s: SessionInfo) => (
    <MenuItem key={s.startYear} checked={s.startYear === session} onSelect={() => setCtx({ session: s.startYear })}>
      {s.label} <span className="text-ink-muted">({SESSION_STATUS_TEXT[s.status]})</span>
    </MenuItem>
  );
  return (
    <Menu
      label="Session"
      trigger={
        <Button variant="ghost" size="sm" iconRight="chevronDown" className="shrink-0" aria-label={`Session ${formatSession(session)}, ${SESSION_STATUS_TEXT[status]}. Change session`}>
          <span className="mtb-num">Session {formatSession(session)}</span>
          {status !== "CURRENT" && <span className="hidden text-small font-normal text-ink-muted sm:inline">· {SESSION_STATUS_TEXT[status]}</span>}
        </Button>
      }
    >
      <MenuLabel>Academic session</MenuLabel>
      {recent.map(item)}
      {older.length > 0 && (
        <>
          <MenuSeparator />
          <MenuLabel>Older sessions</MenuLabel>
          {older.map(item)}
        </>
      )}
    </Menu>
  );
}

function Notifications() {
  const ctx = useCtx();
  const navigate = useNavigate();
  const canApprove = useCan("approvals.decide");
  const approvals = useQuery({ ...dashboardQueries.approvals(ctx), enabled: canApprove });
  // Failed SMS today comes from the dashboard figures. The bell only reads them when the Dashboard has already loaded
  // them (enabled: false never fetches): that query is the heaviest in the app, and the bell is on every page.
  const canDashboard = useCan("dashboard.view");
  const summary = useQuery({ ...dashboardQueries.summary(ctx), enabled: false });
  // Report notifications (ready, failed, scheduled report sent) are the user's own, from GET /notifications.
  const canReports = useCan("reports.view");
  const reportUnread = useReportNotificationCount(canReports);
  // A teacher's own notifications (register reminders, marks returned, leave decisions), at the campus on screen; not
  // for head office through the super admin's every-permission role (see canTeach).
  const user = useSessionUser();
  const canTeachHere = canTeach(user, ctx.campus) && ctx.campus !== "ALL";
  const teaching = useQuery({ ...teacherQueries.notifications(ctx), enabled: canTeachHere });
  const teachingUnread = teaching.data?.filter((n) => !n.read).length ?? 0;
  // Calendar entries that start within two days, for those who run the school day (dashboard or attendance screens).
  const canAttendance = useCan("attendance.view");
  const canCalendarNotices = canDashboard || canAttendance;
  const calendarUnread = useCalendarNoticeCount(canCalendarNotices);
  const count = (approvals.data?.length ?? 0) + (canDashboard && summary.data?.sms?.failed ? 1 : 0) + reportUnread + teachingUnread + calendarUnread;
  // "You're all caught up" only when the menu lists nothing at all: calendar and report items stay listed once read.
  const calendarListed = useCalendarNoticesListed(canCalendarNotices);
  const reports = useQuery({ ...notificationsQueries.list(), enabled: canReports });
  const nothingListed =
    !(canApprove && approvals.data && approvals.data.length > 0) && !(canDashboard && summary.data?.sms && summary.data.sms.failed > 0) && !canTeachHere && !calendarListed && !(canReports && (reports.data?.length ?? 0) > 0);
  const path = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "");
  const openApprovals = () => {
    if (path === "/dashboard") document.getElementById("approvals")?.scrollIntoView({ behavior: "smooth" });
    else void navigate({ to: "/dashboard", hash: "approvals" });
  };
  return (
    <Menu
      label="Notifications"
      align="end"
      trigger={
        <span className="relative inline-flex">
          <IconButton icon="bell" label={`Notifications${count ? `, ${count} new` : ""}`} />
          {count > 0 && (
            <span className="pointer-events-none absolute right-0.5 top-0.5 grid h-4 min-w-4 place-content-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-none text-on-danger" aria-hidden="true">
              {count}
            </span>
          )}
        </span>
      }
    >
      <MenuLabel>Notifications</MenuLabel>
      {canApprove && approvals.data && approvals.data.length > 0 && (
        // The approvals list is on the dashboard: from any other page this opened nothing (audit, 07-Dec-2026).
        <MenuItem icon="checkSquare" onSelect={openApprovals}>
          {plural(approvals.data.length, "approval")} waiting for you
        </MenuItem>
      )}
      {canDashboard && summary.data?.sms && summary.data.sms.failed > 0 && (
        <MenuItem icon="alertCircle" onSelect={() => void navigate({ to: "/sms/delivery" })}>
          {formatCount(summary.data.sms.failed)} SMS failed today
        </MenuItem>
      )}
      {canTeachHere && (
        <MenuItem icon="bell" onSelect={() => void navigate({ to: "/teaching/notifications" })}>
          {teachingUnread ? `${teachingUnread} unread teaching ${teachingUnread === 1 ? "notification" : "notifications"}` : "Teaching notifications"}
        </MenuItem>
      )}
      {nothingListed && <MenuLabel>You're all caught up</MenuLabel>}
      <CalendarNoticeItems enabled={canCalendarNotices} canOpen={canAttendance} />
      {/* each section of the menu is ruled off from the one above, as the School calendar section is */}
      {canReports && (reports.data?.length ?? 0) > 0 && <MenuSeparator />}
      <ReportNotificationItems enabled={canReports} />
    </Menu>
  );
}

function UserMenu() {
  const user = useSessionUser();
  const role = useRoleLabel();
  const { theme, setTheme } = useAppearance();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const signOut = useMutation({
    mutationFn: authApi.logout,
    onSettled: async () => {
      queryClient.clear();
      // replace: Back must not return to the signed-in page that was just left
      await navigate({ to: "/login", replace: true });
    },
  });
  if (!user) return null;
  return (
    <Menu
      label="Account"
      align="end"
      trigger={
        <button type="button" className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1 hover:bg-surface-hover" aria-label={`${user.name}, ${role}. Account menu`}>
          <Avatar name={user.name.replace(/^(Mrs|Mr|Ms)\s+/, "")} size="sm" />
          <span className="hidden whitespace-nowrap text-left leading-tight xl:grid">
            <span className="font-medium text-ink">{user.name}</span>
            <span className="text-small text-ink-muted">{role}</span>
          </span>
          <Icon name="chevronDown" size={16} className="text-ink-muted" />
        </button>
      }
    >
      <MenuLabel>{role}</MenuLabel>
      {/* Requirements Revision #01 (R5): any staff member's own check in / check out (teachers also have it on Today) */}
      <MenuItem icon="clock" onSelect={() => void navigate({ to: "/hr/my-attendance" })}>
        My attendance
      </MenuItem>
      <MenuItem icon={theme === "dark" ? "sun" : "moon"} onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? "Light mode" : "Dark mode"}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon="logout" onSelect={() => signOut.mutate()}>
        Sign out
      </MenuItem>
    </Menu>
  );
}

/**
 * "All SMS paused by Admin at 04-Nov-2026, 10:41 AM · Resume" on every staff page while the kill switch is on.
 * Sending is switched off in this system anyway (backend module 10, D1): resuming only lifts the paused checks.
 */
function SmsPausedBanner() {
  // the kill switch is group-wide: resume needs an all-campus grant (the backend checks it at ALL)
  const canResume = useCanGroupWide("sms.pause");
  // only for people who write or read messages (a teacher has nothing to do with SMS)
  const canSmsView = useCan("sms.view");
  const canSmsSend = useCan("sms.send");
  const smsUser = canSmsView || canSmsSend || canResume;
  const status = useQuery({ ...smsStatusQueries.status(), enabled: smsUser });
  const queryClient = useQueryClient();
  const toast = useToast();
  // kept until the call succeeds, so a retry after a lost reply can't record the resume twice
  const resumeKey = useRef(newIdempotencyKey());
  const resume = useMutation({
    mutationFn: () => smsStatusApi.resume(resumeKey.current),
    onSuccess: (data) => {
      resumeKey.current = newIdempotencyKey();
      queryClient.setQueryData(smsStatusQueries.status().queryKey, data);
      toast({ title: "SMS resumed", message: "Messages can be written again. Sending is switched off in this system, so they stay held in the outbox." });
    },
  });
  const s = status.data;
  if (!smsUser || !s?.paused) return null;
  return (
    <Banner
      tone="danger"
      title={`All SMS paused by ${s.pausedBy ?? "Admin"}${s.pausedAt ? ` at ${formatDateTime(s.pausedAt)}` : ""}.`}
      actions={
        canResume ? (
          <Button size="sm" variant="secondary" loading={resume.isPending} onClick={() => resume.mutate()}>
            Resume
          </Button>
        ) : undefined
      }
    >
      {/* the reason may end with its own full stop ("…never sent.." before, test run F-033) */}
      {s.reason ? `Reason: ${s.reason.trim().replace(/[.\s]+$/, "")}. ` : ""}No new messages can be sent until SMS is resumed.
    </Banner>
  );
}

function ReadOnlyBanner() {
  const readOnly = useReadOnly();
  const status = useSessionStatus();
  const { session } = useCtx();
  const setCtx = useSetCtx();
  if (status === "CURRENT") return null;
  const back = (
    <Button size="sm" variant="secondary" onClick={() => setCtx({ session: CURRENT_SESSION })}>
      Switch to {formatSession(CURRENT_SESSION)}
    </Button>
  );
  if (status === "PLANNED") {
    return (
      <Banner tone="info" title={readOnly ? `Viewing ${formatSession(session)} — planned.` : `Preparing ${formatSession(session)} — planned.`} actions={back}>
        {readOnly
          ? "Daily work opens when it becomes the current session. Its sections and teachers can be prepared in Setup › Classes and sections and Setup › Teacher allotment."
          : "Sections, seats, rooms and teachers set up here are ready when the session becomes current."}
      </Banner>
    );
  }
  return (
    <Banner tone="info" title={status === "CLOSED" ? `Viewing ${formatSession(session)} — closed and locked.` : `Viewing ${formatSession(session)} — read-only.`} actions={back}>
      Past sessions can be viewed and printed but not changed.
    </Banner>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const user = useSessionUser();
  // An account with no rights at all gets a plain "no access" page instead of an empty app.
  if (hasNoAccess(user)) return <NoAccess user={user!} />;
  return <StaffShell>{children}</StaffShell>;
}

function StaffShell({ children }: { children?: ReactNode }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [searchOpen, setSearchOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const phone = useMediaQuery(PHONE_QUERY);
  // Search finds students, families, applicants and receipts: only for those who can see students (a teacher can't).
  const canSearch = useCan("students.view");
  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("mtb.sidebar", c ? "open" : "collapsed");
      } catch {
        /* storage blocked */
      }
      return !c;
    });
  };
  return (
    <div className="flex min-h-screen bg-surface">
      <a href="#main" className="mtb-sr-only focus:not-sr-only focus:[clip:auto] focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface-raised focus:p-2">
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phones: menu · campus · search · bell · account (session moves into the menu). Tablets add the session and the
            search field; the sidebar rail carries the pages. */}
        <header className="mtb-topbar sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-border px-2 shadow-sm sm:gap-3 sm:px-4">
          <RouteProgress />
          <IconButton icon="menu" label="Open menu" className="md:hidden" aria-haspopup="dialog" aria-expanded={navOpen} onClick={() => setNavOpen(true)} />
          <CampusSwitcher />
          <div className="hidden sm:block">
            <SessionSwitcher />
          </div>
          {/* No search bar in the header (user request, 20-Nov-2026): search opens from the icon on the right, or Ctrl+K. */}
          {canSearch && <SearchTrigger onOpen={() => setSearchOpen(true)} />}
          <div className="mx-auto hidden md:block" aria-hidden="true" />
          <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0 md:gap-3">
            {canSearch && <IconButton icon="search" label="Search (Ctrl+K)" aria-keyshortcuts="Control+K" onClick={() => setSearchOpen(true)} />}
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mtb-page grid min-w-0 flex-1 content-start gap-4 p-3 outline-none sm:p-4 lg:p-6">
          <SmsPausedBanner />
          <ReadOnlyBanner />
          {!children && <ModuleBack />}
          {children ?? <Outlet />}
        </main>
      </div>
      {/* Only on phones: turning a tablet or widening the window shows the sidebar instead. */}
      <MobileNav open={navOpen && phone} onClose={() => setNavOpen(false)} />
      {canSearch && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />}
      {import.meta.env.VITE_USE_MOCKS !== "false" && (
        <Suspense fallback={null}>
          <DemoControls />
        </Suspense>
      )}
    </div>
  );
}
