import { formatDate, type IsoDate } from "@mtb/domain";
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import { cx, initials } from "../lib/cx";

/** In the shape of what will appear. Never a spinner on a whole page. */
export function Skeleton({ width = "100%", height = 14, style, className }: { width?: number | string; height?: number | string; style?: CSSProperties; className?: string }) {
  return <span className={cx("mtb-skeleton", className)} style={{ width, height, ...style }} aria-hidden="true" />;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <span className="mtb-spinner" role="status" aria-label={label} />;
}

export interface EmptyStateProps {
  icon?: IconName;
  title?: ReactNode;
  description?: ReactNode;
  /** The one action that fills it. */
  action?: ReactNode;
  /** Smaller, for a short note inside a side panel: a 40px round icon, a 14px title, less air (variants.css). */
  compact?: boolean;
  /** "success": the icon on green, for an all-clear ("No possible duplicates"). */
  tone?: "success";
  className?: string;
}

/** Says what would appear here and offers the one action that fills it. */
export function EmptyState({ icon = "inbox", title, description, action, compact, tone, className }: EmptyStateProps) {
  return (
    <div className={cx("mtb-empty", compact && "mtb-empty-compact", tone && `mtb-empty-${tone}`, className)}>
      <div className="mtb-empty-icon">
        <Icon name={icon} />
      </div>
      {title && <h3>{title}</h3>}
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export interface PermissionDeniedProps {
  /** Role and campus the user has, e.g. "Teacher — Khalid Campus". */
  role: string;
  /** What they tried to open, e.g. "Accounts". */
  page: string;
  /** Who can grant access. */
  grantedBy?: string;
  action?: ReactNode;
}

/** EmptyState with the lock icon, naming the role the user has here and who can grant more. */
export function PermissionDenied({ role, page, grantedBy = "your campus admin", action }: PermissionDeniedProps) {
  return (
    <EmptyState
      icon="lock"
      title={`You don't have access to ${page}`}
      description={
        <>
          You are signed in as <b>{role}</b>, which can't open {page}. If you need it for your work, ask {grantedBy} to add it to your role.
        </>
      }
      action={action}
    />
  );
}

export interface BannerProps {
  tone?: "info" | "warning" | "danger" | "success" | "neutral";
  icon?: IconName;
  title?: ReactNode;
  actions?: ReactNode;
  /**
   * For an alert that asks for a decision (attendance below a concession's line): a thin edge in the tone's colour,
   * the title on a line of its own in 14px, the actions centred beside both lines (variants.css).
   */
  prominent?: boolean;
  className?: string;
  role?: string;
  children?: ReactNode;
}

/** A banner describes the state the page is in; a toast describes an event. */
export function Banner({ tone = "info", icon, title, actions, prominent, className, role, children }: BannerProps) {
  const ic: IconName = icon ?? ({ info: "info", warning: "alert", danger: "alertCircle", success: "checkCircle", neutral: "info" } as const)[tone];
  return (
    <div className={cx("mtb-banner", `mtb-banner-${tone}`, prominent && "mtb-banner-prominent", className)} role={role ?? (tone === "danger" ? "alert" : "status")}>
      <Icon name={ic} />
      <div style={{ flex: 1 }}>
        {title && <b className="mtb-banner-title">{title} </b>}
        {children}
      </div>
      {actions && <div className="mtb-banner-actions">{actions}</div>}
    </div>
  );
}

export interface AvatarProps {
  name: string;
  size?: "sm" | "lg" | "xl";
  tone?: 1 | 2 | 3 | 4;
  src?: string;
  className?: string;
}

/**
 * Photo addresses that already failed to load (most records have no photo, and the API answers 404). Remembered for
 * the whole visit so a register, a search or a second visit to a page does not ask for the same missing photo again.
 */
const missingPhotos = new Set<string>();

/** Notes that a photo address has no picture (e.g. a probe answered 404), so avatars skip it. */
export function markPhotoMissing(src: string | undefined) {
  if (src) missingPhotos.add(src);
}

/** Forgets a missing photo after one was added, so the new picture is asked for. */
export function forgetMissingPhoto(src: string | undefined) {
  if (src) missingPhotos.delete(src);
}

/** The photo, or initials when there is none (or it fails to load). Decorative: the name always appears beside it. */
export function Avatar({ name, size, tone, src, className }: AvatarProps) {
  const t = tone ?? ((name.length % 4) + 1);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showPhoto = !!src && src !== failedSrc && !missingPhotos.has(src);
  const onError = () => {
    markPhotoMissing(src);
    setFailedSrc(src ?? null);
  };
  return (
    <span className={cx("mtb-avatar", size && `mtb-avatar-${size}`, t > 1 && `tone-${t}`, showPhoto && "has-photo", className)} aria-hidden="true">
      {showPhoto ? <img src={src} alt="" loading="lazy" decoding="async" onError={onError} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} /> : initials(name || "?")}
    </span>
  );
}

/**
 * A printed photo box: the photo when there is one, else `fallback` (the old empty box or outline). Loads eagerly so the
 * photo is there when the print dialog opens.
 */
export function PhotoBox({ src, className, fallback, label = "" }: { src?: string; className?: string; fallback?: ReactNode; label?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || src === failedSrc || missingPhotos.has(src)) return <>{fallback ?? null}</>;
  const onError = () => {
    markPhotoMissing(src);
    setFailedSrc(src);
  };
  return <img src={src} alt={label} className={className} loading="eager" decoding="sync" onError={onError} style={{ objectFit: "cover" }} />;
}

/**
 * Numbered steps of a form. `ringed`: 22px white rings, the current step filled and done steps tinted, or filled too
 * with "filled"; `compact`: tighter gaps and shorter lines (variants.css; the ring colour follows --mtb-steps-ring).
 */
export function Stepper({ steps, current, label = "Progress", ringed, compact }: { steps: string[]; current: number; label?: string; ringed?: boolean | "filled"; compact?: boolean }) {
  return (
    <ol
      className={cx("mtb-steps", ringed && "mtb-steps-ringed", ringed === "filled" && "mtb-steps-filled", compact && "mtb-steps-compact")}
      aria-label={label}
      style={{ listStyle: "none", margin: 0, padding: 0 }}
    >
      {steps.map((s, i) => (
        <Fragment key={s}>
          {i > 0 && <li className="mtb-step-sep" aria-hidden="true" />}
          <li className={cx("mtb-step", i === current && "is-active", i < current && "is-done")} aria-current={i === current ? "step" : undefined}>
            <span className="mtb-step-n">{i < current ? <Icon name="check" size={14} label="Done" /> : i + 1}</span>
            {s}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}

export interface TimelineItem {
  id: string;
  date: IsoDate;
  title: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  tone?: "brand" | "neutral" | "success" | "warning" | "danger" | "info";
}

/** Dated events, newest last: Admitted, Promoted, section changes, Transfer in, Left. */
export function Timeline({ items, label = "History" }: { items: TimelineItem[]; label?: string }) {
  return (
    <ol className="mtb-timeline" aria-label={label}>
      {items.map((item) => (
        <li key={item.id} className="mtb-timeline-item">
          <span className={cx("mtb-timeline-dot", item.tone && item.tone !== "neutral" && `tone-${item.tone}`)} aria-hidden="true">
            <Icon name={item.icon ?? "clock"} />
          </span>
          <div>
            <time className="mtb-timeline-date" dateTime={item.date}>
              {formatDate(item.date)}
            </time>
            <div className="mtb-timeline-title">{item.title}</div>
            {item.description && <div className="mtb-timeline-desc">{item.description}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A single key: <Kbd>F2</Kbd> */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="mtb-kbd">{children}</kbd>;
}

/** On-screen keyboard hints, e.g. F2 Search · ↑ ↓ Move · Space Select · Enter Continue · Esc Back. */
export function ShortcutHints({ items, label = "Keyboard shortcuts" }: { items: Array<{ keys: string[]; label: string }>; label?: string }) {
  return (
    <ul className="mtb-shortcuts" aria-label={label}>
      {items.map((s) => (
        <li key={s.label} className="mtb-shortcut">
          {s.keys.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
          <span>{s.label}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The Madrasat-ul-Banat crest, the school's logo from the old system (torch, crescent and book; each app serves it as
 * /mtb-crest-sm.png from its public folder). It sits on a white tile so the black lines stay readable in dark mode.
 * `bare`: on white without the tile's padding and rounded corners, for a crest set in its own frame (the dashboard's
 * halo); its height can then be changed by a wrapper through --mtb-crest-size (a smaller crest on a phone).
 */
export function Crest({ size = 40, bare, className }: { size?: number; bare?: boolean; className?: string }) {
  return (
    <img
      src="/mtb-crest-sm.png"
      alt=""
      aria-hidden="true"
      className={cx("mtb-crest", className)}
      width={Math.round((size * 441) / 683)}
      height={size}
      style={
        bare
          ? { height: `var(--mtb-crest-size, ${size}px)`, width: "auto", background: "#fff", flex: "none" }
          : { height: size, width: "auto", background: "#fff", borderRadius: 4, padding: Math.max(1, Math.round(size / 24)), flex: "none" }
      }
    />
  );
}
