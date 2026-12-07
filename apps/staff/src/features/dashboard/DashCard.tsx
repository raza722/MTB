import { cx, Icon } from "@mtb/ui";
import { Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";

/** A dashboard panel: title and one-line description on the left, controls on the right, no divider. */
export function DashCard({
  title,
  description,
  actions,
  className,
  style,
  children,
  id,
  anchor,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id: string;
  /** The section's own id, for a card that links and menus scroll to ("/dashboard#approvals"). */
  anchor?: string;
}) {
  return (
    <section id={anchor} className={cx("mtb-card mtb-dash-card mtb-rise", className)} style={style} aria-labelledby={`${id}-title`}>
      <header className="mtb-dash-card-head">
        <div className="min-w-0">
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="mtb-dash-card-actions">{actions}</div>}
      </header>
      <div className="mtb-dash-card-body">{children}</div>
    </section>
  );
}

/** The link at the top right of a card ("Registers ›", "Calendar ›"). */
export function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mtb-dash-link">
      {children}
      <Icon name="chevronRight" size={14} />
    </Link>
  );
}
