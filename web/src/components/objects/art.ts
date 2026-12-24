import * as THREE from "three";
import { showWhole } from "./fit";
import { QR_ROWS, QR_SIZE } from "./qr";
import type { Art, Kind } from "./types";

// Everything the 3D objects wear is painted here with canvas 2D and handed to
// the GPU as a texture, so there are no model or texture files to download.

const BLUE = "#5465FF";
const DEEP = "#363AF5";
const NAVY = "#161750";
const INK = "#060E53";
const PAPER = "#FFFFFF";

/** Ticket proportions, shared by the painter and the model (height = 1.9 × width). */
export const TICKET = { h: 1.9, tear: 0.6 };

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  return { c, ctx };
}

function texture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const family = () => getComputedStyle(document.body).fontFamily;

/**
 * WebGL refuses images from another domain unless that server opts in, and the
 * media server does not. Going through Next's image route makes them
 * same-origin, and phones get a resized copy instead of the full upload.
 */
function textureUrl(src: string) {
  if (/^(blob|data):/.test(src) || /\/\/(localhost|127\.0\.0\.1)/.test(src)) return src;
  return `/_next/image?url=${encodeURIComponent(src)}&w=640&q=75`;
}

export function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    // A slow or missing cover must not hold up the whole scene.
    const timer = setTimeout(() => resolve(null), 9000);
    img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = textureUrl(src);
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(next).width <= width) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  const cut = lines.length > maxLines;
  return lines.slice(0, maxLines).map((l, i) => {
    let s = l;
    const mark = cut && i === maxLines - 1 ? "…" : "";
    while (s.length > 1 && ctx.measureText(s + mark).width > width) s = s.slice(0, -1);
    return s === l && !mark ? s : `${s.trimEnd()}…`;
  });
}

function text(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number,
  o: { size: number; weight?: number; color?: string; width: number; lines?: number; lead?: number },
) {
  ctx.font = `${o.weight ?? 700} ${o.size}px ${family()}`;
  ctx.fillStyle = o.color ?? INK;
  ctx.textBaseline = "alphabetic";
  const lines = wrap(ctx, value, o.width, o.lines ?? 1);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * o.size * (o.lead ?? 1.12)));
  return y + lines.length * o.size * (o.lead ?? 1.12);
}

/** The cover when a product has no picture: brand shapes, one motif per kind. */
function brandCover(ctx: CanvasRenderingContext2D, kind: Kind, w: number, h: number, title: string) {
  const s = Math.max(w, h);
  if (kind === "ticket" || kind === "card") {
    ctx.fillStyle = BLUE;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = DEEP;
    for (let i = 0; i < 14; i += 2) {
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 1.02);
      ctx.arc(w / 2, h * 1.02, s * 1.5, Math.PI + (i * Math.PI) / 14, Math.PI + ((i + 1) * Math.PI) / 14);
      ctx.fill();
    }
    ctx.fillStyle = "#DDE8FF";
    ctx.beginPath(); ctx.arc(w / 2, h * 1.02, s * 0.3, Math.PI, 0); ctx.fill();
  } else if (kind === "book") {
    ctx.fillStyle = "#DDE8FF";
    ctx.fillRect(0, 0, w, h);
    [BLUE, DEEP, NAVY].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(w, h, s * (0.72 - i * 0.2), 0, Math.PI * 2); ctx.fill();
    });
  } else {
    ctx.fillStyle = "#9CB6FF";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#DDE8FF";
    ctx.beginPath(); ctx.arc(w * 0.3, h * 0.72, s * 0.44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.beginPath(); ctx.arc(w * 0.56, h * 0.72, s * 0.44, 0, Math.PI * 2); ctx.fill();
  }
  if (title) {
    text(ctx, title, w * 0.08, w * 0.19, {
      size: w * 0.125, weight: 800, width: w * 0.84, lines: 3, lead: 1.04,
      color: kind === "ticket" || kind === "card" ? PAPER : INK,
    });
  }
}

function cover(ctx: CanvasRenderingContext2D, kind: Kind, art: Art, img: HTMLImageElement | null, w: number, h: number) {
  if (!img) return brandCover(ctx, kind, w, h, art.title);
  const whole = showWhole(img.naturalWidth / img.naturalHeight, w / h);
  if (whole) {
    // A tiny copy stretched back up is a cheap blur that works in every browser.
    const tiny = canvas(10, Math.max(1, Math.round((10 * h) / w)));
    tiny.ctx.drawImage(img, 0, 0, tiny.c.width, tiny.c.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tiny.c, 0, 0, w, h);
  }
  const k = Math[whole ? "min" : "max"](w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * k;
  const ih = img.naturalHeight * k;
  if (whole) return ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  // Flyers carry their headline near the top, so crop more from the bottom.
  ctx.drawImage(img, (w - iw) / 2, (h - ih) * 0.3, iw, ih);
}

function qr(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const m = size / QR_SIZE;
  ctx.fillStyle = INK;
  QR_ROWS.forEach((row, r) => {
    for (let c = 0; c < QR_SIZE; c++) {
      // The half-pixel overlap stops hairline gaps between modules.
      if ((row >> (QR_SIZE - 1 - c)) & 1) ctx.fillRect(x + c * m, y + r * m, m + 0.5, m + 0.5);
    }
  });
}

/** Cuts the ticket outline: round corners, a bite each side and the tear line. */
function cutTicket(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const tear = h - w * TICKET.tear;
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, w * 0.055); ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  for (const x of [0, w]) { ctx.beginPath(); ctx.arc(x, tear, w * 0.05, 0, Math.PI * 2); ctx.fill(); }
  const step = w / 27;
  for (let i = 2; i < 26; i++) { ctx.beginPath(); ctx.arc(i * step, tear, step * 0.24, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalCompositeOperation = "source-over";
}

export function ticketFront(art: Art, img: HTMLImageElement | null) {
  const w = 640;
  const h = w * TICKET.h;
  const { c, ctx } = canvas(w, h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);

  const m = 26;
  const top = h - w * TICKET.tear;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(m, m, w - m * 2, top - m * 2, 16); ctx.clip();
  ctx.translate(m, m);
  cover(ctx, "ticket", art, img, w - m * 2, top - m * 2);
  ctx.restore();

  const code = 208;
  const pad = 40;
  const col = w - pad * 2 - code - 30;
  qr(ctx, w - pad - code, top + 66, code);
  const end = text(ctx, art.title || "Darra", pad, top + 102, { size: 43, weight: 800, width: col, lines: 3, lead: 1.08 });
  if (art.when) text(ctx, art.when, pad, Math.max(end + 12, top + 200), { size: 27, weight: 600, width: col, lines: 2, lead: 1.25, color: DEEP });
  text(ctx, art.where || "Admit one", pad, h - 42, { size: 25, weight: 600, width: col, color: "#4B5563" });
  cutTicket(ctx, w, h);
  return texture(c);
}

export function ticketBack() {
  const w = 512;
  const h = w * TICKET.h;
  const { c, ctx } = canvas(w, h);
  ctx.fillStyle = BLUE;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = DEEP;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.34, w * 0.36, 0, Math.PI * 2); ctx.fill();
  text(ctx, "Darra", w * 0.27, h * 0.36, { size: 88, weight: 800, width: w, color: PAPER });
  cutTicket(ctx, w, h);
  return texture(c);
}

export function bookFront(art: Art, img: HTMLImageElement | null) {
  const { c, ctx } = canvas(640, 960);
  cover(ctx, "book", art, img, 640, 960);
  // The groove where a real cover bends beside the spine.
  const g = ctx.createLinearGradient(0, 0, 58, 0);
  g.addColorStop(0, "rgba(6,14,83,.05)");
  g.addColorStop(0.45, "rgba(6,14,83,.42)");
  g.addColorStop(0.62, "rgba(255,255,255,.26)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 58, 960);
  return texture(c);
}

export function cardFront(art: Art, img: HTMLImageElement | null) {
  const { c, ctx } = canvas(720, 900);
  cover(ctx, "card", art, img, 720, 900);
  return texture(c);
}

export function bookPage(art: Art) {
  const { c, ctx } = canvas(512, 768);
  ctx.fillStyle = "#FCFCFF";
  ctx.fillRect(0, 0, 512, 768);
  const g = ctx.createLinearGradient(0, 0, 120, 0);
  g.addColorStop(0, "rgba(6,14,83,.2)");
  g.addColorStop(1, "rgba(6,14,83,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 120, 768);
  const end = text(ctx, art.title, 72, 250, { size: 48, weight: 800, width: 380, lines: 5 });
  if (art.seller) text(ctx, art.seller, 72, end + 16, { size: 26, weight: 500, width: 380, color: "#4B5563" });
  return texture(c);
}

/** The stacked edges of the pages. */
export function pageEdge() {
  const { c, ctx } = canvas(64, 64);
  ctx.fillStyle = "#F4F5FC";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#CDD2E6";
  for (let x = 1; x < 64; x += 4) ctx.fillRect(x, 0, 1.4, 64);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function sleeveFront(art: Art, img: HTMLImageElement | null) {
  const { c, ctx } = canvas(768, 768);
  cover(ctx, "disc", art, img, 768, 768);
  return texture(c);
}

/** Grooves, with the cover art again on the round label in the middle. */
export function discFace(art: Art, img: HTMLImageElement | null) {
  const n = 1024;
  const { c, ctx } = canvas(n, n);
  ctx.fillStyle = "#0E1138";
  ctx.fillRect(0, 0, n, n);
  for (let r = n * 0.19; r < n * 0.485; r += 3.2) {
    ctx.strokeStyle = `rgba(151,165,255,${0.05 + 0.13 * Math.abs(Math.sin(r * 0.73) * Math.sin(r * 0.061))})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(n / 2, n / 2, r, 0, Math.PI * 2); ctx.stroke();
  }
  const l = n * 0.345;
  ctx.save();
  ctx.beginPath(); ctx.arc(n / 2, n / 2, l / 2, 0, Math.PI * 2); ctx.clip();
  ctx.translate((n - l) / 2, (n - l) / 2);
  cover(ctx, "disc", { ...art, title: "" }, img, l, l);
  ctx.restore();
  ctx.fillStyle = "#0E1138";
  ctx.beginPath(); ctx.arc(n / 2, n / 2, n * 0.014, 0, Math.PI * 2); ctx.fill();
  return texture(c);
}

/** The two bright wedges of light a record keeps while it turns underneath. */
export function discShine() {
  const n = 512;
  const { c, ctx } = canvas(n, n);
  const g = ctx.createConicGradient(0.5, n / 2, n / 2);
  for (const at of [0.08, 0.58]) {
    g.addColorStop(at - 0.07, "rgba(194,212,255,0)");
    g.addColorStop(at, "rgba(194,212,255,.42)");
    g.addColorStop(at + 0.09, "rgba(194,212,255,0)");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(n / 2, n / 2, n * 0.49, 0, Math.PI * 2);
  ctx.arc(n / 2, n / 2, n * 0.18, 0, Math.PI * 2, true);
  ctx.fill();
  return texture(c);
}

/** Soft shadow for devices where real shadows would cost too much. */
export function softShadow() {
  const { c, ctx } = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, "rgba(6,14,83,.5)");
  g.addColorStop(0.55, "rgba(6,14,83,.2)");
  g.addColorStop(1, "rgba(6,14,83,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return texture(c);
}
