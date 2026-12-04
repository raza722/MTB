import type { CSSProperties, ReactNode } from "react";
import { useAppearance } from "../../../app/appearance";
import { footerBoxes } from "../../../app/print/letterhead";
import "./documents.css";

/**
 * A4_LANDSCAPE: wide registers and sign-for sheets. A4_LABELS: eight postal labels to an A4 sheet. The three ID papers
 * (an A4 or Letter sheet of cards, or a card-size page) have no page margin: IdCardSheets places every card and cut
 * guide on the full page itself, as the PDF does.
 */
export type Paper = "A4" | "A5" | "ID_SHEET" | "ID_SHEET_LETTER" | "ID_CARD" | "A4_LANDSCAPE" | "A4_LABELS";

const PAGE_SIZE: Record<Paper, string> = {
  A4: "size: A4 portrait; margin: 10mm;",
  A5: "size: A5 portrait; margin: 8mm;",
  ID_SHEET: "size: 210mm 297mm; margin: 0;",
  ID_SHEET_LETTER: "size: 215.9mm 279.4mm; margin: 0;",
  ID_CARD: "size: 85.6mm 54mm; margin: 0;",
  A4_LANDSCAPE: "size: A4 landscape; margin: 10mm 10mm 14mm;",
  A4_LABELS: "size: A4 portrait; margin: 10mm;",
};

/**
 * The @page rule. With `footer` the old report footer is printed on every page: "Print DateTime …" bottom left (or
 * the note given, when it is not "Printed …") and "Page No x of y" bottom right.
 */
function pageRule(paper: Paper, footer?: string | boolean) {
  const note = typeof footer === "string" && !/^Printed /.test(footer) ? footer : undefined;
  const boxes = footer ? footerBoxes(note) : "";
  return `@page { ${PAGE_SIZE[paper]}${boxes} }`;
}

/**
 * Wraps printable documents: only this area prints, always in the light theme, on the paper size given.
 * The page rule here overrides the app's default A5 receipt page while the preview is open.
 * On screen the paper sits on a grey desk, zoomed to fit. `footer` (true, or a note) adds the old report footer.
 */
export function PrintSheet({ paper, label, zoom = 0.72, footer, children }: { paper: Paper; label: string; zoom?: number; footer?: string | boolean; children: ReactNode }) {
  const { accent } = useAppearance();
  return (
    <div className="mtb-doc-desk" aria-label={label}>
      <style>{pageRule(paper, footer)}</style>
      <div className="mtb-doc-zoom" style={{ "--doc-zoom": zoom } as CSSProperties}>
        <div data-theme="light" data-accent={accent} className="mtb-print-area">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Prints after React has painted the document. */
export function printNow() {
  window.setTimeout(() => window.print(), 60);
}
