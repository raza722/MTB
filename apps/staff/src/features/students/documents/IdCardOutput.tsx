import { formatCount } from "@mtb/domain";
import { Banner, Button, Segmented, Select, Switch } from "@mtb/ui";
import { Fragment, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useAppearance } from "../../../app/appearance";
import { BACK_DPI, buildCardPdf, CARD_PAPERS, FRONT_DPI, packCard, rasterizeCard, saveBlob, sheetLayout, type CardColour, type CardFaces, type CardPaper } from "./cardPdf";
import { PrintSheet, printNow, type Paper } from "./print";
import { IdCard, IdCardBack, IdCardSheets, type DocInput } from "./templates";

const PAGE: Record<CardPaper, Paper> = { A4: "ID_SHEET", LETTER: "ID_SHEET_LETTER", CARD: "ID_CARD" };
const PAPERS: CardPaper[] = ["A4", "LETTER", "CARD"];

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Waits until every image in the box has loaded or failed (a student without a photo gets the outline). */
async function imagesReady(root: HTMLElement) {
  await Promise.all(
    [...root.querySelectorAll("img")].map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((r) => {
            img.addEventListener("load", () => r(), { once: true });
            img.addEventListener("error", () => r(), { once: true });
          }),
    ),
  );
}

/**
 * ID cards ready for the printer (change request 03-Dec-2026, Module 03): the paper to print on (an A4 or Letter
 * sheet of cards with cut guides, or card-size pages for a card printer), the back of the card, and two ways out:
 * the browser's own print, or a PDF file in RGB or CMYK for a print shop. One card or a whole class: the same box.
 *
 * `draft` is a batch that has no serial numbers yet: it is only previewed, and printed or saved once issued.
 */
export function IdCardOutput({
  cards,
  name,
  zoom = 0.5,
  draft = false,
  actions = true,
  beforeOutput,
}: {
  cards: DocInput[];
  /** For the file's name and title: "7-B", or a card's serial. */
  name: string;
  zoom?: number;
  draft?: boolean;
  /** false where the panel prints through its own button (a reprint that is logged with a reason): only the setup shows. */
  actions?: boolean;
  /** Runs before the print dialog opens or the PDF is made, e.g. to log a reprint; a thrown error is shown and stops it. */
  beforeOutput?: () => Promise<void>;
}) {
  const { accent } = useAppearance();
  const [paper, setPaper] = useState<CardPaper>("A4");
  const [colour, setColour] = useState<CardColour>("RGB");
  const [cutMarks, setCutMarks] = useState(true);
  const [backs, setBacks] = useState(false);
  const [stage, setStage] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const layout = sheetLayout(paper);
  const onCard = paper === "CARD";
  const sides = backs ? 2 : 1;
  const pages = (onCard ? cards.length : Math.ceil(cards.length / layout.perPage)) * sides;

  const exportPdf = async () => {
    setError(null);
    if (typeof CompressionStream === "undefined") {
      setError("This browser can't make the PDF. Use Print and choose “Save as PDF”, or open the app in Edge or Chrome.");
      return;
    }
    setProgress({ done: 0, total: cards.length });
    try {
      await beforeOutput?.();
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error ? e.message : "The PDF could not be made.");
      return;
    }
    // The cards are drawn once more at their real size, off the screen, and each is turned into the file's picture.
    flushSync(() => setStage(true));
    try {
      await nextFrame();
      const root = stageRef.current!;
      await imagesReady(root);
      await nextFrame();
      await nextFrame();
      const faces: CardFaces[] = [];
      for (let i = 0; i < cards.length; i++) {
        const face = async (side: "f" | "b") => packCard(await rasterizeCard(root.querySelector<HTMLElement>(`[data-face="${side}${i}"] > *`)!, side === "f" ? FRONT_DPI : BACK_DPI), colour);
        const front = await face("f");
        faces.push(backs ? { front, back: await face("b") } : { front });
        setProgress({ done: i + 1, total: cards.length });
        await new Promise((r) => window.setTimeout(r, 0));
      }
      const title = `ID cards ${name}`;
      saveBlob(buildCardPdf(faces, { paper, colour, cutMarks: cutMarks && !onCard, title }), `${title} - ${CARD_PAPERS[paper].label} - ${colour}.pdf`.replace(/[\\/:*?"<>|]/g, "-"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The PDF could not be made.");
    } finally {
      setStage(false);
      setProgress(null);
    }
  };

  const print = async () => {
    setError(null);
    try {
      await beforeOutput?.();
      printNow();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The cards could not be printed.");
    }
  };

  return (
    <div className="grid gap-3">
      <section className="mtb-no-print grid gap-3 rounded-lg border border-border p-3" aria-label="Print setup">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Paper"
            value={paper}
            onChange={(e) => setPaper(e.target.value as CardPaper)}
            options={PAPERS.map((p) => ({ value: p, label: CARD_PAPERS[p].label }))}
            help={CARD_PAPERS[paper].note}
          />
          <div className={actions ? "grid content-start gap-1.5" : "hidden"}>
            <span className="mtb-label">Colour of the PDF</span>
            <Segmented aria-label="Colour of the PDF" value={colour} onChange={(v) => setColour(v as CardColour)} options={[{ value: "RGB", label: "RGB" }, { value: "CMYK", label: "CMYK" }]} />
            <span className="text-small text-ink-muted">{colour === "CMYK" ? "For a print shop or press: four inks, text in black ink only." : "For office and card printers, and for the screen."}</span>
          </div>
        </div>
        <div className="grid gap-2">
          <Switch label="Cut guides in the margins" disabled={onCard} checked={cutMarks && !onCard} onChange={(e) => setCutMarks(e.target.checked)} />
          <Switch label="The back of the card too" checked={backs} onChange={(e) => setBacks(e.target.checked)} />
          <span className="text-small text-ink-muted">
            {backs
              ? onCard
                ? "Each card's back follows its front, for a card printer that prints both sides."
                : "The backs come on the next sheet in mirrored order, so they line up when the printer turns the sheet over."
              : "Fronts only."}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!draft && actions && (
            <>
              <Button icon="printer" disabled={cards.length === 0 || progress !== null} onClick={() => void print()}>
                Print
              </Button>
              <Button variant="primary" icon="download" disabled={cards.length === 0} loading={progress !== null} loadingLabel={progress ? `Making the PDF… ${progress.done} of ${progress.total}` : "Making the PDF…"} onClick={() => void exportPdf()}>
                Download PDF
              </Button>
            </>
          )}
          <span className="text-small text-ink-muted">
            {formatCount(cards.length)} {cards.length === 1 ? "card" : "cards"} · {formatCount(pages)} {pages === 1 ? "page" : "pages"} of {layout.paper.w} × {layout.paper.h} mm
            {draft ? " · printed and saved once the cards are issued" : !actions ? " · Reprint… prints on this paper" : ""}
          </span>
        </div>
        {error && <Banner tone="danger">{error}</Banner>}
      </section>
      <PrintSheet paper={PAGE[paper]} label={`ID cards ${name}`} zoom={onCard ? Math.max(zoom, 0.8) : zoom}>
        <IdCardSheets cards={cards} backs={backs} paper={paper} cutMarks={cutMarks} />
      </PrintSheet>
      {stage &&
        createPortal(
          <div ref={stageRef} className="mtb-idstage" data-theme="light" data-accent={accent} aria-hidden="true">
            {cards.map((c, i) => (
              <Fragment key={i}>
                <div data-face={`f${i}`}>
                  <IdCard d={c} />
                </div>
                {backs && (
                  <div data-face={`b${i}`}>
                    <IdCardBack d={c} />
                  </div>
                )}
              </Fragment>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
