"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, ImagePlus, Move, Share2, ShieldCheck, Ticket } from "lucide-react";

/*
 * "I will be attending TASOMFEST '26" card maker. Everything happens in the
 * browser: the photo is drawn onto a <canvas> and never uploaded anywhere.
 *
 * The template is the organisers' flyer. The new photo and name label are
 * drawn exactly over the sample person's photo and label, at the positions
 * below, measured in pixels on the 864 × 1080 template.
 */
const TEMPLATE_SRC = "/tasomfest/attending-template.jpg";
const T = {
  w: 864,
  h: 1080,
  photo: { x: 141, y: 392, w: 318, h: 381, r: 8 },
  // The new label is never smaller than the sample's, so none of it peeks out.
  label: { cx: 300.5, top: 735, h: 60, minW: 246, maxW: 380, r: 11 },
};
const OUT = 1.25; // export at 1080 × 1350
const EVENT_HREF = "/products/taraba-social-media-festival";
const ROLES = ["Attendee", "Speaker", "Mentor", "Host", "Volunteer"];
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;

type Pan = { x: number; y: number };

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Size of the photo once it covers the frame at this zoom, and how far it may move. */
function photoFit(img: { width: number; height: number }, zoom: number) {
  const { w, h } = T.photo;
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * s;
  const dh = img.height * s;
  return { dw, dh, maxX: (dw - w) / 2, maxY: (dh - h) / 2 };
}

const clampPan = (p: Pan, img: { width: number; height: number } | null, zoom: number): Pan => {
  if (!img) return { x: 0, y: 0 };
  const { maxX, maxY } = photoFit(img, zoom);
  return { x: Math.max(-maxX, Math.min(maxX, p.x)), y: Math.max(-maxY, Math.min(maxY, p.y)) };
};

function labelText(name: string, role: string) {
  const n = name.trim().toUpperCase();
  const r = role.trim().toUpperCase();
  if (!n) return "YOUR NAME";
  return r ? `${n} (${r})` : n;
}

/** Split into two lines at the space nearest the middle. */
function twoLines(text: string): [string, string] {
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  }
  return best < 0 ? [text, ""] : [text.slice(0, best), text.slice(best + 1)];
}

function draw(
  ctx: CanvasRenderingContext2D,
  template: HTMLImageElement,
  photo: CanvasImageSource & { width: number; height: number } | null,
  zoom: number,
  pan: Pan,
  text: string,
  font: string,
) {
  ctx.save();
  ctx.setTransform(OUT, 0, 0, OUT, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(template, 0, 0, T.w, T.h);

  // Photo: covers the sample photo completely (1px bleed over its edge).
  const { x, y, w, h, r } = T.photo;
  ctx.save();
  roundRect(ctx, x - 1, y - 1, w + 2, h + 2, r);
  ctx.clip();
  ctx.fillStyle = "#9cdca6";
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  if (photo) {
    const { dw, dh } = photoFit(photo, zoom);
    ctx.drawImage(photo, x + (w - dw) / 2 + pan.x, y + (h - dh) / 2 + pan.y, dw, dh);
  } else {
    // Placeholder silhouette until a photo is chosen.
    ctx.fillStyle = "#7cc98a";
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h * 0.36, w * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h * 0.92, w * 0.36, h * 0.3, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();

  // Name label: same shape and colours as the flyer's, at least as big.
  const L = T.label;
  const pad = 18;
  let lines: string[] = [text];
  let size = 22;
  const fits = (ls: string[], s: number) => {
    ctx.font = `800 ${s}px ${font}`;
    return Math.max(...ls.map((l) => ctx.measureText(l).width)) <= L.maxW - pad * 2;
  };
  while (size > 15 && !fits(lines, size)) size -= 0.5;
  if (!fits(lines, size)) {
    lines = twoLines(text);
    size = 19;
    while (size > 11 && !fits(lines, size)) size -= 0.5;
  }
  ctx.font = `800 ${size}px ${font}`;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const lw = Math.min(L.maxW, Math.max(L.minW, textW + pad * 2));
  const lx = L.cx - lw / 2;
  const grad = ctx.createLinearGradient(0, L.top, 0, L.top + L.h);
  grad.addColorStop(0, "#0a7c13");
  grad.addColorStop(1, "#036a08");
  roundRect(ctx, lx, L.top, lw, L.h, L.r);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "#cdf7df";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineH = size * 1.15;
  const firstY = L.top + L.h / 2 - ((lines.length - 1) * lineH) / 2 + 1;
  lines.forEach((l, i) => ctx.fillText(l, L.cx, firstY + i * lineH, L.maxW - pad * 2));
  ctx.restore();
}

/** Decode the upload and shrink it so dragging stays smooth on phones. */
async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // browsers apply the camera's EXIF rotation here
    const s = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fileSlug = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "card";

export function AttendingCard() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [template, setTemplate] = useState<HTMLImageElement | null>(null);
  const [font, setFont] = useState("sans-serif");
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; pan: Pan } | null>(null);

  // Template image and the site font (next/font gives it a generated name).
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.src = TEMPLATE_SRC;
    const family =
      getComputedStyle(document.documentElement).getPropertyValue("--font-plus-jakarta-sans").trim() || "sans-serif";
    Promise.all([img.decode(), document.fonts.load(`800 22px ${family}`).catch(() => [])]).then(() => {
      if (!alive) return;
      setFont(family);
      setTemplate(img);
    }).catch(() => alive && setError("The card template didn't load. Check your connection and refresh."));
    try {
      const probe = new File([new Blob(["x"], { type: "image/jpeg" })], "x.jpg", { type: "image/jpeg" });
      setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShare(false);
    }
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !template) return;
    const id = requestAnimationFrame(() => draw(c.getContext("2d")!, template, photo, zoom, pan, labelText(name, role), font));
    return () => cancelAnimationFrame(id);
  }, [template, photo, zoom, pan, name, role, font]);

  const pick = useCallback(async (file?: File | null) => {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setError("That file isn't a photo. Choose a JPG or PNG image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("That photo is too large. Choose one under 30 MB.");
      return;
    }
    try {
      setPhoto(await loadPhoto(file));
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } catch {
      setError("We couldn't open that photo. Try a JPG or PNG (some iPhone HEIC photos only open on the phone that took them).");
    }
  }, []);

  const onZoom = (z: number) => {
    setZoom(z);
    setPan((p) => clampPan(p, photo, z));
  };

  // Dragging the photo: pointer movement on screen → template pixels.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!photo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, pan };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const c = canvasRef.current;
    if (!d || d.id !== e.pointerId || !c) return;
    const k = T.w / c.getBoundingClientRect().width;
    setPan(clampPan({ x: d.pan.x + (e.clientX - d.x) * k, y: d.pan.y + (e.clientY - d.y) * k }, photo, zoom));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const ready = !!template && !!photo && name.trim().length > 0;

  const toFile = () =>
    new Promise<File>((resolve, reject) => {
      canvasRef.current!.toBlob(
        (b) => (b ? resolve(new File([b], `tasomfest-26-${fileSlug(name)}.jpg`, { type: "image/jpeg" })) : reject()),
        "image/jpeg",
        0.92,
      );
    });

  const download = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const f = await toFile();
      const url = URL.createObjectURL(f);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("Couldn't create the image. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const f = await toFile();
      await navigator.share({
        files: [f],
        title: "I will be attending TASOMFEST '26",
        text: "I will be attending TASOMFEST '26! Make yours and get your ticket at darra.com.ng/tasomfest",
      });
    } catch (e) {
      // Closing the share sheet is not an error.
      if (!(e instanceof DOMException && e.name === "AbortError")) setError("Sharing didn't work here. Use Download instead.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-12">
      {/* Preview */}
      <div className="mx-auto w-full max-w-[460px]">
        <div className="relative overflow-hidden rounded-3xl border border-line bg-surface shadow-sm">
          <canvas
            ref={canvasRef}
            width={T.w * OUT}
            height={T.h * OUT}
            aria-label="Preview of your TASOMFEST '26 card"
            className="block h-auto w-full"
          />
          {!template && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-inset text-sm text-subtle">Loading template…</div>
          )}
          {/* Drag area over the photo frame only, so the rest of the page still scrolls on phones. */}
          {photo && (
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="absolute cursor-grab touch-none active:cursor-grabbing"
              style={{
                left: `${(T.photo.x / T.w) * 100}%`,
                top: `${(T.photo.y / T.h) * 100}%`,
                width: `${(T.photo.w / T.w) * 100}%`,
                height: `${((T.label.top - T.photo.y) / T.h) * 100}%`,
              }}
              aria-hidden
            />
          )}
        </div>
        {photo && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-subtle">
            <Move className="h-3.5 w-3.5" /> Drag your photo to move it
          </p>
        )}
      </div>

      {/* Controls */}
      <div className="space-y-6">
        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="mb-3 text-sm font-semibold text-ink">1. Your photo</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files?.[0]);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong px-4 py-5 text-sm font-medium text-accent-link transition-colors hover:border-brand-500 hover:bg-brand-soft"
          >
            <ImagePlus className="h-5 w-5" />
            {photo ? "Change photo" : "Choose a photo"}
          </button>
          {photo && (
            <label className="mt-4 block">
              <span className="mb-2 block text-xs font-medium text-body">Zoom</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => onZoom(Number(e.target.value))}
                className="w-full accent-brand-500"
              />
            </label>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-xs text-subtle">
            <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" />
            Your photo stays on your device. Nothing is uploaded.
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6">
          <p className="mb-3 text-sm font-semibold text-ink">2. Your name</p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 40))}
            placeholder="e.g. Amina Bello"
            autoComplete="name"
            className="w-full rounded-xl border border-line-strong bg-page px-4 py-3 text-base text-ink outline-none placeholder:text-faint focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            aria-label="Your name"
          />
          <p className="mb-2 mt-4 text-xs font-medium text-body">Role (optional)</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRole(role === r ? "" : r)}
                aria-pressed={role === r}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  role === r ? "border-brand-500 bg-brand-500 text-white" : "border-line-strong text-body hover:border-brand-500"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <input
            value={role}
            onChange={(e) => setRole(e.target.value.slice(0, 24))}
            placeholder="Or type your own"
            className="w-full rounded-xl border border-line-strong bg-page px-4 py-3 text-base text-ink outline-none placeholder:text-faint focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            aria-label="Role (optional)"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-err-soft px-4 py-3 text-sm text-err">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={download}
            disabled={!ready || busy}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 font-semibold text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Download image
          </button>
          {canShare && (
            <button
              type="button"
              onClick={share}
              disabled={!ready || busy}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-brand-500 px-6 py-3.5 font-semibold text-accent-link transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" /> Share
            </button>
          )}
        </div>
        {!ready && <p className="-mt-3 text-center text-xs text-subtle">Add your photo and name to download your card.</p>}

        <Link
          href={EVENT_HREF}
          className="group flex items-center justify-between gap-4 rounded-3xl bg-ink-dark p-6 text-white transition-shadow hover:shadow-lg"
        >
          <span>
            <span className="block text-sm text-brand-100">Haven&apos;t got your ticket yet?</span>
            <span className="mt-1 block text-lg font-semibold">Get your TASOMFEST &apos;26 ticket</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-ink-dark">
            <Ticket className="h-4 w-4" /> Get ticket
          </span>
        </Link>
      </div>
    </div>
  );
}
