// Module pages open reports instead of drawing their own (user, 27-Nov-2026: "module should only have CTA or function
// which should navigate to report page and so report is generated"). One panel of report cards, each opening Reports
// with the module page's choices as its starting filters.
import { reportsQueries, type ReportCatalogueItem } from "@mtb/api";
import { Icon, Panel, Skeleton, StatusBadge } from "@mtb/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useCtx } from "../../app/session";
import { MODULE_ICON } from "./shell";
import "./reports.css";

export interface ReportLink {
  /** Catalogue report id. */
  id: string;
  /** Starting filters (the report's filter keys); empty values are left out. */
  f?: Record<string, string | undefined>;
  /** One line under the description, e.g. "Opens on today's date". */
  note?: string;
  /** A card title and description of its own, when one report is offered twice with different starting choices. */
  title?: string;
  description?: string;
}

function cleanFilters(f: ReportLink["f"]): Record<string, string> | undefined {
  if (!f) return undefined;
  const out = Object.fromEntries(Object.entries(f).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  return Object.keys(out).length ? out : undefined;
}

/** The link alone, for a page header button: opens the report with the starting filters. */
export function ReportLinkButton({ id, f, className, children }: { id: string; f?: ReportLink["f"]; className?: string; children: React.ReactNode }) {
  const filters = cleanFilters(f);
  return (
    <Link to="/reports/$reportId" params={{ reportId: id }} search={(filters ? { f: filters } : {}) as never} className={className}>
      {children}
    </Link>
  );
}

/**
 * Report cards for a module page. Names and descriptions come from the catalogue, so a report the user's role can't
 * open is not shown; with none left the panel says so.
 */
export function ReportLinks({ id = "reports", title = "Reports", description, links }: { id?: string; title?: string; description?: string; links: ReportLink[] }) {
  const ctx = useCtx();
  const cat = useQuery(reportsQueries.catalogue(ctx));
  const byId = new Map<string, ReportCatalogueItem>((cat.data?.reports ?? []).map((r) => [r.id, r]));
  const shown = links.map((l) => ({ l, r: byId.get(l.id) })).filter((x): x is { l: ReportLink; r: ReportCatalogueItem } => Boolean(x.r));
  return (
    <Panel id={id} title={title} description={description ?? "Each opens in Reports, ready to view on screen, print, export to Excel or schedule."}>
      {cat.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {links.map((l, i) => (
            <Skeleton key={`${l.id}-${i}`} className="h-28" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="m-0 text-small text-ink-muted">Your role can't open these reports at this campus.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ l, r }, i) => {
            const filters = cleanFilters(l.f);
            return (
              <article key={`${r.id}-${i}`} className="rpt-card">
                <div className="rpt-card-head">
                  <span className="rpt-card-icon" aria-hidden="true">
                    <Icon name={MODULE_ICON[r.module]} size={18} />
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <h3 className="rpt-card-title">
                      <Link to="/reports/$reportId" params={{ reportId: r.id }} search={(filters ? { f: filters } : {}) as never}>
                        {l.title ?? r.name}
                      </Link>
                    </h3>
                  </div>
                </div>
                <div className="grid content-start gap-1.5">
                  <p className="rpt-card-desc">{l.description ?? r.description}</p>
                  {l.note && <p className="rpt-replaces m-0">{l.note}</p>}
                </div>
                <div className="rpt-card-foot">
                  {r.background && (
                    <StatusBadge status="info" dot={false}>
                      Runs in background
                    </StatusBadge>
                  )}
                  <span className="inline-flex items-center gap-1 font-medium text-brand-ink">
                    Open report <Icon name="arrowRight" size={14} />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
