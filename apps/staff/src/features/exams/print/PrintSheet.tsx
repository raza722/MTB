import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { useAppearance } from "../../../app/appearance";
import { footerBoxes } from "../../../app/print/letterhead";
import "../exams.css";

export type ExamPaper = "A4" | "A4L";

const SIZE: Record<ExamPaper, string> = { A4: "A4 portrait", A4L: "A4 landscape" };

/**
 * Wraps printable exam documents: only this area prints, always in the light theme, on the paper given.
 * The page rule overrides the app's default A5 receipt page while the preview is on screen. `footer` (default on)
 * prints the old footer on every page: "Print DateTime …" bottom left and "Page No x of y" bottom right; documents the
 * old system printed without it (result cards, envelope tags, the two-copy script marking list) turn it off.
 * A table wider than its document is shrunk to the document's width (useFitTables).
 */
export function PrintSheet({ paper, label, zoom, footer = true, children }: { paper: ExamPaper; label: string; zoom?: number; footer?: boolean; children: ReactNode }) {
  const { accent } = useAppearance();
  const zoomRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  useFitTables(zoomRef, areaRef);
  const rule = `@page { size: ${SIZE[paper]}; margin: 8mm 8mm ${footer ? "11mm" : "8mm"};${footer ? footerBoxes() : ""} }`;
  return (
    <div className="exams-desk" aria-label={label}>
      <style>{rule}</style>
      <div ref={zoomRef} className="exams-zoom" style={{ "--doc-zoom": zoom ?? (paper === "A4L" ? 0.52 : 0.66) } as CSSProperties}>
        <div ref={areaRef} data-theme="light" data-accent={accent} className="mtb-print-area">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * A table wider than its document (a master sheet with many courses or subjects) was cut off at the right edge, on
 * screen and on paper, and the print dialog's Scale only shrank the cut-off page (user report, 27-Nov-2026). Such a
 * table is now zoomed down to the document's width, so the preview shows what prints and Scale works on the whole
 * sheet. Measured with the preview's own zoom taken off, so the figures are the printed ones; re-run when the
 * documents change, when fonts arrive and before printing.
 */
function useFitTables(zoomRef: RefObject<HTMLDivElement | null>, areaRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const area = areaRef.current;
    const wrap = zoomRef.current;
    if (!area || !wrap) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const docs = [...area.querySelectorAll<HTMLElement>(".exams-doc")];
      if (!docs.length || !area.getClientRects().length) return;
      const previewZoom = wrap.style.zoom;
      wrap.style.zoom = "1";
      for (const doc of docs) {
        const tables = [...doc.querySelectorAll<HTMLElement>("table")].filter((t) => !t.parentElement?.closest("table"));
        for (const t of tables) t.style.zoom = "";
        const box = doc.getBoundingClientRect();
        const cs = getComputedStyle(doc);
        const right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
        for (const t of tables) {
          for (let tries = 0; tries < 4; tries++) {
            const r = t.getBoundingClientRect();
            if (r.width === 0 || r.right <= right + 0.5) break;
            const now = Number(t.style.zoom || 1);
            t.style.zoom = String(Math.floor(now * ((right - r.left) / r.width) * 0.985 * 1000) / 1000);
          }
        }
      }
      wrap.style.zoom = previewZoom;
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    fit();
    const watch = new MutationObserver(later);
    watch.observe(area, { childList: true, subtree: true, characterData: true });
    void document.fonts?.ready.then(later);
    window.addEventListener("beforeprint", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("beforeprint", fit);
      if (frame) cancelAnimationFrame(frame);
    };
  });
}

/** Prints after React has painted the document. */
export function printNow() {
  window.setTimeout(() => window.print(), 60);
}
