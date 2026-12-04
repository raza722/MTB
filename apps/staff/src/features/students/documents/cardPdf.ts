/*
 * Print-ready ID cards (change request 03-Dec-2026, Module 03): the paper a batch of cards is laid out on, and a PDF
 * of it for a print shop or a card printer, in RGB or CMYK.
 *
 * One layout serves both outputs. `sheetLayout` gives every card's place on the page and the cut guides, in mm; the
 * on-screen preview and the browser's own print draw from it (IdCardSheets), and so does the PDF, so what is printed
 * from the browser and what is sent as a file are the same sheet.
 *
 * The PDF is written here, without a library. Each card face is the real card as the browser draws it, rasterised
 * (the front, all text, at 600 dpi; the back, with the photo, at 300 dpi, the resolution card printers work at and
 * more than a school photo holds). Text is part of the picture, so the file needs no fonts and looks the same on any
 * machine. The pictures are stored without loss
 * (Flate with PNG prediction) in DeviceRGB or DeviceCMYK. Cut guides are vector hairlines. CMYK is a direct
 * conversion (no press profile): black and greys go to the black plate only, so text prints in pure black ink.
 */

export const CARD_W = 85.6; // CR80, mm
export const CARD_H = 54;

export type CardPaper = "A4" | "LETTER" | "CARD";
export type CardColour = "RGB" | "CMYK";

interface PaperDef {
  label: string;
  /** What the preview and dialogs say about it. */
  note: string;
  w: number;
  h: number;
  cols: number;
  rows: number;
  colGap: number;
  rowGap: number;
  /** The CSS @page size. */
  css: string;
}

export const CARD_PAPERS: Record<CardPaper, PaperDef> = {
  A4: { label: "A4 sheet", note: "10 cards to a sheet, 210 × 297 mm", w: 210, h: 297, cols: 2, rows: 5, colGap: 8, rowGap: 2.5, css: "210mm 297mm" },
  LETTER: { label: "Letter sheet", note: "8 cards to a sheet, 8.5 × 11 in", w: 215.9, h: 279.4, cols: 2, rows: 4, colGap: 8, rowGap: 6, css: "215.9mm 279.4mm" },
  CARD: { label: "Card (CR80)", note: "One card to a page, 85.6 × 54 mm, for a card printer", w: CARD_W, h: CARD_H, cols: 1, rows: 1, colGap: 0, rowGap: 0, css: `${CARD_W}mm ${CARD_H}mm` },
};

/**
 * On card-size paper the artwork is drawn a little smaller than the card, so its black border is not on the cut edge
 * (a border printed edge to edge shows every fraction of a millimetre the card is off).
 */
export const CARD_PAGE_SCALE = (CARD_W - 3) / CARD_W;

export interface Slot {
  /** Top-left corner on the page, mm. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CutMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SheetLayout {
  paper: PaperDef;
  perPage: number;
  /** Row by row, left to right. */
  slots: Slot[];
  /** Hairlines in the margins, in line with every card edge: where the guillotine cuts. Empty on card paper. */
  marks: CutMark[];
}

const MARK_GAP = 1.5; // from the card edge, mm
const MARK_LEN = 4;

export function sheetLayout(paper: CardPaper): SheetLayout {
  const p = CARD_PAPERS[paper];
  if (paper === "CARD") {
    const w = CARD_W * CARD_PAGE_SCALE;
    const h = CARD_H * CARD_PAGE_SCALE;
    return { paper: p, perPage: 1, slots: [{ x: (p.w - w) / 2, y: (p.h - h) / 2, w, h }], marks: [] };
  }
  const gridW = p.cols * CARD_W + (p.cols - 1) * p.colGap;
  const gridH = p.rows * CARD_H + (p.rows - 1) * p.rowGap;
  const left = (p.w - gridW) / 2;
  const top = (p.h - gridH) / 2;
  const slots: Slot[] = [];
  for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) slots.push({ x: left + c * (CARD_W + p.colGap), y: top + r * (CARD_H + p.rowGap), w: CARD_W, h: CARD_H });
  const marks: CutMark[] = [];
  for (let c = 0; c < p.cols; c++) {
    for (const x of [left + c * (CARD_W + p.colGap), left + c * (CARD_W + p.colGap) + CARD_W]) {
      marks.push({ x1: x, y1: top - MARK_GAP - MARK_LEN, x2: x, y2: top - MARK_GAP });
      marks.push({ x1: x, y1: top + gridH + MARK_GAP, x2: x, y2: top + gridH + MARK_GAP + MARK_LEN });
    }
  }
  for (let r = 0; r < p.rows; r++) {
    for (const y of [top + r * (CARD_H + p.rowGap), top + r * (CARD_H + p.rowGap) + CARD_H]) {
      marks.push({ x1: left - MARK_GAP - MARK_LEN, y1: y, x2: left - MARK_GAP, y2: y });
      marks.push({ x1: left + gridW + MARK_GAP, y1: y, x2: left + gridW + MARK_GAP + MARK_LEN, y2: y });
    }
  }
  return { paper: p, perPage: p.cols * p.rows, slots, marks };
}

/**
 * Where the back of the card in slot `i` goes on the following page, so the two sides meet when the sheet is turned
 * over on its long edge: the same row, the columns swapped.
 */
export function backSlot(layout: SheetLayout, i: number): number {
  const { cols } = layout.paper;
  return Math.floor(i / cols) * cols + (cols - 1 - (i % cols));
}

/* ------------------------------------------------------------------------------------------------ the card as pixels */

/** Dots per inch of a card face in the file. */
export const FRONT_DPI = 600;
export const BACK_DPI = 300;

/**
 * A data: URL of an image the page has already loaded (the photo, the crest), so it can go inside an SVG. A photo
 * straight from a camera is far larger than its 26 mm box needs: it is brought down to what 600 dpi can show and
 * kept as a JPEG on white; small artwork (the crest) stays a PNG with its transparent parts.
 */
function inlineImage(img: HTMLImageElement): string | null {
  if (!img.complete || !img.naturalWidth) return null;
  const MAX = 1400;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const big = scale < 1;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (big) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return big ? c.toDataURL("image/jpeg", 0.95) : c.toDataURL("image/png");
}

/** Copies what the browser worked out for `from` (and everything under it) onto the copy, so it needs no stylesheet. */
function freezeStyles(from: Element, to: Element) {
  const cs = getComputedStyle(from);
  const style = (to as HTMLElement | SVGElement).style;
  for (const prop of cs) style.setProperty(prop, cs.getPropertyValue(prop));
  if (from instanceof HTMLImageElement && to instanceof HTMLImageElement) {
    const data = inlineImage(from);
    if (data) to.src = data;
    else to.removeAttribute("src");
    to.removeAttribute("srcset");
    to.removeAttribute("loading");
  }
  for (let i = 0; i < from.children.length; i++) freezeStyles(from.children[i]!, to.children[i]!);
}

/**
 * The card element as the browser draws it, at the resolution given. The element must be on the page, laid out at its
 * real size (not zoomed) with its images loaded. Transparent corners outside the card's rounded border come back white.
 */
export async function rasterizeCard(el: HTMLElement, dpi: number): Promise<ImageData> {
  const rect = el.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  const W = Math.round((CARD_W * dpi) / 25.4);
  const H = Math.round((CARD_H * dpi) / 25.4);
  const copy = el.cloneNode(true) as HTMLElement;
  freezeStyles(el, copy);
  copy.style.margin = "0";
  copy.style.boxShadow = "none";
  const xhtml = new XMLSerializer().serializeToString(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.decoding = "sync";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("The card could not be drawn for the PDF."));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H);
}

/* ------------------------------------------------------------------------------------------------ colour and packing */

/**
 * RGBA pixels (already on white) to the image's samples: RGB as they are, or CMYK with all the grey taken by black
 * (C = M = Y = 0 for black, white and every grey in between; a coloured pixel keeps only the ink above its grey).
 */
export function samples(px: ImageData, colour: CardColour): Uint8Array {
  const n = px.width * px.height;
  const d = px.data;
  if (colour === "RGB") {
    const out = new Uint8Array(n * 3);
    for (let i = 0, o = 0; i < n * 4; i += 4) {
      out[o++] = d[i]!;
      out[o++] = d[i + 1]!;
      out[o++] = d[i + 2]!;
    }
    return out;
  }
  const out = new Uint8Array(n * 4);
  for (let i = 0, o = 0; i < n * 4; i += 4) {
    const c = 255 - d[i]!;
    const m = 255 - d[i + 1]!;
    const y = 255 - d[i + 2]!;
    const k = Math.min(c, m, y);
    if (k === 255) {
      out[o++] = 0;
      out[o++] = 0;
      out[o++] = 0;
      out[o++] = 255;
    } else {
      const s = 255 / (255 - k);
      out[o++] = Math.round((c - k) * s);
      out[o++] = Math.round((m - k) * s);
      out[o++] = Math.round((y - k) * s);
      out[o++] = k;
    }
  }
  return out;
}

/** PNG's Paeth filter on every row (what /Predictor 15 expects): smooth areas and flat white pack far smaller. */
function paeth(data: Uint8Array, width: number, height: number, bpp: number): Uint8Array {
  const row = width * bpp;
  const out = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y++) {
    const src = y * row;
    const dst = y * (row + 1);
    out[dst] = 4;
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? data[src + x - bpp]! : 0;
      const b = y > 0 ? data[src + x - row]! : 0;
      const c = x >= bpp && y > 0 ? data[src + x - row - bpp]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[dst + 1 + x] = (data[src + x]! - pred) & 255;
    }
  }
  return out;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One card face ready for the file. */
export interface PackedImage {
  width: number;
  height: number;
  colour: CardColour;
  data: Uint8Array;
}

export async function packCard(px: ImageData, colour: CardColour): Promise<PackedImage> {
  const bpp = colour === "CMYK" ? 4 : 3;
  return { width: px.width, height: px.height, colour, data: await deflate(paeth(samples(px, colour), px.width, px.height, bpp)) };
}

/* ------------------------------------------------------------------------------------------------ the PDF */

const MM = 72 / 25.4;
const num = (v: number) => (Math.round(v * 1000) / 1000).toString();

/** A PDF text string for the document's title: UTF-16BE in hex, so any name survives. */
function pdfText(s: string): string {
  let hex = "FEFF";
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
}

function pdfDate(d: Date): string {
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `(D:${p(d.getFullYear(), 4)}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())})`;
}

export interface CardFaces {
  front: PackedImage;
  back?: PackedImage;
}

export interface CardPdfOptions {
  paper: CardPaper;
  colour: CardColour;
  /** Cut guides on sheets (never on card paper). */
  cutMarks: boolean;
  title: string;
}

/**
 * The cards on the paper chosen, as a PDF. With backs, each page of fronts is followed by its page of backs (on a
 * sheet, mirrored for turning over on the long edge; on card paper, front then back for each card).
 */
export function buildCardPdf(cards: CardFaces[], o: CardPdfOptions): Blob {
  const layout = sheetLayout(o.paper);
  const { paper } = layout;
  const pw = paper.w * MM;
  const ph = paper.h * MM;
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(bytes as BlobPart);
    length += bytes.length;
  };
  let objects = 0;
  const reserve = () => ++objects;
  const begin = (id: number) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
  };

  push("%PDF-1.4\n%âãÏÓ\n");
  const catalog = reserve();
  const pages = reserve();
  const info = reserve();

  const image = (img: PackedImage): number => {
    const id = reserve();
    const n = img.colour === "CMYK" ? 4 : 3;
    begin(id);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /Device${img.colour} /BitsPerComponent 8 /Interpolate false` +
        ` /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${n} /BitsPerComponent 8 /Columns ${img.width} >> /Length ${img.data.length} >>\nstream\n`,
    );
    push(img.data);
    push("\nendstream\nendobj\n");
    return id;
  };

  // The page's drawing: each image in its slot, then the cut guides as 0.25 pt black hairlines.
  const pageIds: number[] = [];
  const page = (placed: Array<{ slot: Slot; img: PackedImage }>) => {
    const refs = placed.map((p) => image(p.img));
    let content = "";
    placed.forEach((p, i) => {
      content += `q ${num(p.slot.w * MM)} 0 0 ${num(p.slot.h * MM)} ${num(p.slot.x * MM)} ${num(ph - (p.slot.y + p.slot.h) * MM)} cm /Im${i} Do Q\n`;
    });
    if (o.cutMarks && layout.marks.length) {
      content += `q ${o.colour === "CMYK" ? "0 0 0 1 K" : "0 0 0 RG"} 0.25 w\n`;
      for (const m of layout.marks) content += `${num(m.x1 * MM)} ${num(ph - m.y1 * MM)} m ${num(m.x2 * MM)} ${num(ph - m.y2 * MM)} l S\n`;
      content += "Q\n";
    }
    const stream = enc.encode(content);
    const contentId = reserve();
    begin(contentId);
    push(`<< /Length ${stream.length} >>\nstream\n`);
    push(stream);
    push("\nendstream\nendobj\n");
    const id = reserve();
    begin(id);
    const box = `[0 0 ${num(pw)} ${num(ph)}]`;
    push(
      `<< /Type /Page /Parent ${pages} 0 R /MediaBox ${box} /TrimBox ${box} /Resources << /XObject << ${refs.map((r, i) => `/Im${i} ${r} 0 R`).join(" ")} >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    pageIds.push(id);
  };

  const withBacks = cards.some((c) => c.back);
  for (let start = 0; start < cards.length; start += layout.perPage) {
    const batch = cards.slice(start, start + layout.perPage);
    if (o.paper === "CARD") {
      const c = batch[0]!;
      page([{ slot: layout.slots[0]!, img: c.front }]);
      if (c.back) page([{ slot: layout.slots[0]!, img: c.back }]);
      continue;
    }
    page(batch.map((c, i) => ({ slot: layout.slots[i]!, img: c.front })));
    if (withBacks) page(batch.flatMap((c, i) => (c.back ? [{ slot: layout.slots[backSlot(layout, i)]!, img: c.back }] : [])));
  }

  begin(catalog);
  push(`<< /Type /Catalog /Pages ${pages} 0 R >>\nendobj\n`);
  begin(pages);
  push(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((p) => `${p} 0 R`).join(" ")}] >>\nendobj\n`);
  begin(info);
  push(`<< /Title ${pdfText(o.title)} /Creator ${pdfText("MTB Central")} /Producer ${pdfText(`MTB Central ID cards (${o.colour})`)} /CreationDate ${pdfDate(new Date())} >>\nendobj\n`);

  const xref = length;
  let table = `xref\n0 ${objects + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= objects; id++) table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${objects + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/** Hands the file to the browser as a download. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
