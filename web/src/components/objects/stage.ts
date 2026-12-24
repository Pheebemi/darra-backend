import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { bookFront, bookPage, cardFront, discFace, loadImage, sleeveFront, softShadow, ticketFront } from "./art";
import { makeBook, makeCard, makeDisc, makeTicket, type Model } from "./models";
import type { Art, Kind } from "./types";

/**
 * One see-through canvas laid over the page. Every object belongs to a few
 * empty boxes in the layout ("slots") and follows whichever one is on screen,
 * so CSS decides where things sit on a phone or a laptop and this file never
 * has to know about breakpoints.
 */

export type SlotName = "hero" | "main" | "sell";

interface Pose { yaw: number; pitch: number; roll: number; act: number }
interface Slot { name: SlotName; el: HTMLElement; x: number; y: number; w: number; h: number }

const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const FOV = 28;
const DIST = 20;
const VIEW_H = 2 * DIST * Math.tan((FOV * Math.PI) / 360);

// p is where the slot is: +1 one screen below the middle, 0 centred, -1 above.
const POSES: Record<Kind, Record<SlotName, (p: number) => Pose>> = {
  ticket: {
    hero: (p) => ({ yaw: -0.42 + p * 0.5, pitch: 0.1, roll: -0.13, act: 0 }),
    main: (p) => ({ yaw: -0.4 + p * 1.1, pitch: 0.05, roll: 0.07 + p * 0.1, act: 0.14 + smooth((-p - 0.12) / 0.5) * 0.86 }),
    sell: (p) => ({ yaw: 0.34 + p * 0.8, pitch: 0.04, roll: 0.07, act: 0 }),
  },
  book: {
    hero: (p) => ({ yaw: 0.52 - p * 0.6, pitch: 0.12, roll: 0.13, act: 0.07 }),
    // Arrives open, shuts to show its cover, and opens again as you move on.
    main: (p) => ({ yaw: 0.44 - Math.abs(p) * 1.25, pitch: 0.12, roll: -0.05, act: 0.02 + smooth((Math.abs(p) - 0.08) / 0.55) * 0.85 }),
    sell: (p) => ({ yaw: 0.5 + p, pitch: 0.08, roll: 0, act: 0.1 }),
  },
  disc: {
    hero: (p) => ({ yaw: -0.5 + p * 0.7, pitch: 0.16, roll: 0.2, act: 0.62 }),
    main: (p) => ({ yaw: -0.46 + p * 1.3, pitch: 0.1, roll: -0.05, act: smooth((0.75 - p) / 0.7) }),
    sell: (p) => ({ yaw: -0.5 + p, pitch: 0.08, roll: -0.06, act: 0.7 }),
  },
  card: {
    hero: (p) => ({ yaw: -0.42 + p * 0.5, pitch: 0.1, roll: -0.08, act: 0 }),
    main: (p) => ({ yaw: -0.42 + p * 1.1, pitch: 0.06, roll: 0.05, act: 0 }),
    sell: (p) => ({ yaw: 0.3 + p, pitch: 0.06, roll: 0, act: 0 }),
  },
};
/** Only the hero overlaps its objects, so only there do they stand apart. */
const DEPTH: Record<Kind, number> = { ticket: 0.9, book: -0.5, disc: -1, card: 0 };
/** How much wider than its closed size each object gets, so it stays in its slot. */
const ROOM: Record<Kind, number> = { ticket: 1.12, book: 1.45, disc: 1.55, card: 1.15 };
const MAKE: Record<Kind, () => Model> = { ticket: makeTicket, book: makeBook, disc: makeDisc, card: makeCard };

/** What an object wears in the shop, and in the seller's try-on if there is one. */
export interface Looks { shop: Art; sell?: Art }

class Actor {
  slots: Slot[] = [];
  mover = new THREE.Group();
  shadow: THREE.Mesh | null = null;
  pose: Pose | null = null;
  spin = 1;
  pending: THREE.Texture[] | null = null;
  drag = 0;
  push = 0;
  held = false;
  /** Pictures for the shop slots and for the seller's try-on slot. */
  looks: Partial<Record<"shop" | "sell", () => THREE.Texture[]>> = {};
  wearing: "shop" | "sell" | null = null;
  request = 0;
  constructor(readonly kind: Kind, readonly model: Model, readonly seed: number) {
    this.mover.rotation.order = "YXZ";
    this.mover.add(model.root);
  }
}

async function paint(kind: Kind, art: Art): Promise<() => THREE.Texture[]> {
  const img = await loadImage(art.cover);
  if (kind === "ticket") return () => [ticketFront(art, img)];
  if (kind === "book") return () => [bookFront(art, img), bookPage(art)];
  if (kind === "card") return () => [cardFront(art, img)];
  return () => [sleeveFront(art, img), discFace(art, img)];
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  kinds: Kind[];
  /** Skip the speed check, for testing on machines with no graphics card. */
  force: boolean;
  calm: boolean;
  onReady(): void;
  onGiveUp(): void;
}

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  private actors: Partial<Record<Kind, Actor>> = {};
  private cast: Actor[];
  private env: THREE.Texture;
  private raf = 0;
  private last = 0;
  private alive = 0;
  private ready = false;
  private dead = false;
  private blank = false;
  private vw = 1;
  private vh = 1;
  private pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  private frames: number[] = [];
  private watched = 0;
  private level: number;
  private key = new THREE.DirectionalLight("#ffffff", 1.6);
  private watcher: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(private o: StageOptions) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    this.level = coarse ? 1 : 2;
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    // No tone mapping: it shifts strong colours, and covers must look as uploaded.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0, 0);

    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.42;

    const key = this.key;
    key.position.set(-3, 5, 15);
    this.scene.add(key);
    this.camera.position.z = DIST;

    if (this.level === 2) {
      this.renderer.shadowMap.enabled = true;
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -12; key.shadow.camera.right = 12;
      key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
      key.shadow.camera.near = 2; key.shadow.camera.far = 34;
      key.shadow.radius = 5;
      key.shadow.bias = -0.0006;
      key.shadow.normalBias = 0.02;
      // The page itself catches the shadows.
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.ShadowMaterial({ color: "#060E53", opacity: 0.24 }));
      wall.position.z = -1.9;
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    this.cast = o.kinds.map((k, i) => (this.actors[k] = new Actor(k, MAKE[k](), i * 2.1)));
    const blob = this.level === 1 ? softShadow() : null;
    for (const a of this.cast) {
      a.mover.visible = false;
      a.mover.traverse((m) => {
        if (!(m instanceof THREE.Mesh) || m.material instanceof THREE.MeshBasicMaterial) return;
        m.castShadow = m.receiveShadow = this.level === 2;
      });
      if (blob) {
        a.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
        a.shadow.renderOrder = -1;
        this.scene.add(a.shadow);
      }
      this.scene.add(a.mover);
    }

    this.watcher = new ResizeObserver(() => this.measure());
    this.watcher.observe(o.root);
    this.watcher.observe(o.canvas);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      this.pointer.x = (e.clientX / innerWidth) * 2 - 1;
      this.pointer.y = (e.clientY / innerHeight) * 2 - 1;
    };
    const lost = (e: Event) => { e.preventDefault(); this.giveUp(); };
    const seen = () => { this.last = 0; this.frames = []; this.watched = 0; };
    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", seen);
    o.canvas.addEventListener("webglcontextlost", lost);
    this.off.push(
      () => removeEventListener("pointermove", move),
      () => document.removeEventListener("visibilitychange", seen),
      () => o.canvas.removeEventListener("webglcontextlost", lost),
    );
    this.measure();
  }

  /** Paint everyone's first outfit, then take over from the flat pictures. */
  async start(looks: Partial<Record<Kind, Looks>>) {
    await document.fonts.load(`800 40px ${getComputedStyle(document.body).fontFamily}`).catch(() => {});
    await Promise.all(this.cast.map(async (a) => {
      const { shop, sell } = looks[a.kind]!;
      [a.looks.shop, a.looks.sell] = await Promise.all([paint(a.kind, shop), sell && paint(a.kind, sell)]);
    }));
    if (this.dead) return;
    this.measure();
    this.ready = true;
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Change what an object wears; it turns around once and comes back dressed. */
  async wear(kind: Kind, where: "shop" | "sell", art: Art) {
    const a = this.actors[kind];
    if (!a) return;
    const id = ++a.request;
    const look = await paint(kind, art);
    if (this.dead || id !== a.request) return;
    a.looks[where] = look;
    if (a.wearing !== where) return;
    if (this.o.calm || !this.ready) { a.model.wear(look()); return; }
    a.pending?.forEach((t) => t.dispose());
    a.pending = look();
    a.spin = 0;
  }

  hold(kind: Kind, held: boolean) { const a = this.actors[kind]; if (a) a.held = held; }
  turn(kind: Kind, dx: number) {
    const a = this.actors[kind];
    if (!a) return;
    a.drag += dx * 0.011;
    a.push = dx * 0.011;
  }

  private measure() {
    const c = this.o.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    if (w !== this.vw || h !== this.vh) {
      this.vw = w;
      this.vh = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.resize();
    }
    for (const a of this.cast) a.slots = [];
    this.o.root.querySelectorAll<HTMLElement>("[data-slot3d]").forEach((el) => {
      const [kind, name] = el.dataset.slot3d!.split(":") as [Kind, SlotName];
      const r = el.getBoundingClientRect();
      this.actors[kind]?.slots.push({ name, el, x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, w: r.width, h: r.height });
    });
    for (const a of this.cast) a.slots.sort((p, q) => p.y - q.y);
  }

  private resize() {
    const cap = this.level === 2 ? 2 : this.level === 1 ? 1.75 : 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cap));
    this.renderer.setSize(this.vw, this.vh, false);
  }

  private loop = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const gap = this.last ? now - this.last : 16;
    this.last = now;
    const dt = Math.min(0.05, gap / 1000);
    const calm = this.o.calm;
    const mid = scrollY + innerHeight / 2;
    this.alive = calm ? 1 : Math.min(1, this.alive + dt / 1.5);
    this.pointer.sx += (this.pointer.x - this.pointer.sx) * Math.min(1, dt * 5);
    this.pointer.sy += (this.pointer.y - this.pointer.sy) * Math.min(1, dt * 5);

    let any = false;
    for (const a of this.cast) any = this.place(a, mid, now / 1000, dt, calm) || any;

    if (any || !this.blank) this.renderer.render(this.scene, this.camera);
    this.blank = !any;
    if (!this.o.canvas.dataset.on) { this.o.canvas.dataset.on = "1"; this.o.onReady(); }
    if (any) this.judge(gap);
  };

  private place(a: Actor, mid: number, time: number, dt: number, calm: boolean) {
    const { kind, model, mover } = a;
    if (!a.slots.length) return (mover.visible = false);
    let i = 0;
    a.slots.forEach((s, n) => { if (Math.abs(s.y - mid) < Math.abs(a.slots[i].y - mid)) i = n; });
    let from = a.slots[i];
    let to = from;
    let t = 0;
    // Neighbouring slots: carry the object across. Far apart: it scrolls away
    // with one and arrives with the next, swapping while it is off screen.
    const j = mid > from.y ? i : i - 1;
    const [up, down] = [a.slots[j], a.slots[j + 1]];
    if (up && down && down.y - up.y < innerHeight * 1.5) {
      from = up;
      to = down;
      t = smooth(((mid - up.y) / (down.y - up.y) - 0.08) / 0.84);
    }

    const pick = (s: Slot) => {
      const pose = POSES[kind][s.name](calm ? 0 : (s.y - mid) / innerHeight);
      // Turn towards the text when the layout puts the object on the left. The
      // book keeps its angle either way, or its spine would be hidden.
      if (s.name === "main" && kind !== "book" && s.x < this.vw * 0.42) pose.yaw *= -1;
      return pose;
    };
    const pa = pick(from);
    const pb = pick(to);
    const want: Pose = {
      yaw: lerp(pa.yaw, pb.yaw, t), pitch: lerp(pa.pitch, pb.pitch, t),
      roll: lerp(pa.roll, pb.roll, t), act: lerp(pa.act, pb.act, t),
    };
    const fit = (s: Slot) => Math.min(s.h, (s.w / ROOM[kind]) * (model.size.h / model.size.w));
    const px = lerp(from.x, to.x, t);
    const py = lerp(from.y, to.y, t) - scrollY;
    const hPx = lerp(fit(from), fit(to), t);

    const seen = py + hPx > -40 && py - hPx < this.vh + 40;
    mover.visible = seen;
    if (a.shadow) a.shadow.visible = seen;
    if (!seen) { a.pose = null; return false; }

    const look = (t > 0.5 ? to : from).name === "sell" ? "sell" : "shop";
    if (a.wearing !== look && a.looks[look]) {
      a.wearing = look;
      a.pending?.forEach((x) => x.dispose());
      a.pending = null;
      a.spin = 1;
      model.wear(a.looks[look]!());
    }

    // Ease towards the wanted pose so a mouse wheel's jumps do not show.
    const k = calm ? 1 : 1 - Math.exp(-dt * 9);
    const p = (a.pose ??= { ...want });
    p.yaw += (want.yaw - p.yaw) * k;
    p.pitch += (want.pitch - p.pitch) * k;
    p.roll += (want.roll - p.roll) * k;
    p.act += (want.act - p.act) * k;

    if (!a.held) {
      a.drag += a.push;
      a.push *= Math.exp(-dt * 4);
      const rest = Math.round(a.drag / (Math.PI * 2)) * Math.PI * 2;
      a.drag += (rest - a.drag) * (1 - Math.exp(-dt * 2.2));
    }
    let extra = a.drag;
    let shut = 1;
    if (a.spin < 1) {
      a.spin = Math.min(1, a.spin + dt / 0.95);
      const e = smooth(a.spin);
      extra += e * Math.PI * 2;
      shut = Math.abs(1 - 2 * e);
      if (e >= 0.5 && a.pending) { model.wear(a.pending); a.pending = null; }
    }

    // The first second: the flat picture on the page lifts off and gains depth.
    const wake = smooth((this.alive - a.seed * 0.06) / 0.72);
    const bob = calm ? 0 : wake;
    const deep = lerp(from.name === "hero" ? 1 : 0, to.name === "hero" ? 1 : 0, t);
    const z = DEPTH[kind] * deep * wake;
    const depthFix = (DIST - z) / DIST;
    const unit = (VIEW_H / this.vh) * depthFix;
    mover.scale.setScalar((hPx * unit) / model.size.h);
    mover.position.set(
      (px - this.vw / 2) * unit + this.pointer.sx * 0.1 * bob,
      (this.vh / 2 - py) * unit + (Math.sin(time * 0.9 + a.seed) * 0.055 - this.pointer.sy * 0.07) * bob,
      z,
    );
    mover.rotation.set(
      (p.pitch + Math.sin(time * 0.7 + a.seed) * 0.03 * bob + this.pointer.sy * 0.1 * bob) * wake,
      (p.yaw + Math.sin(time * 0.55 + a.seed * 2) * 0.055 * bob + this.pointer.sx * 0.16 * bob) * wake + extra,
      p.roll * wake,
    );
    model.act(p.act * wake * shut);
    if (!calm) model.tick?.(dt);

    if (a.shadow) {
      const s = mover.scale.x;
      a.shadow.scale.set(s * model.size.w * 1.75, s * model.size.h * 1.35, 1);
      a.shadow.position.set(mover.position.x + s * 0.12, mover.position.y - s * 0.2, z - 1.4);
      (a.shadow.material as THREE.MeshBasicMaterial).opacity = wake;
    }
    return true;
  }

  /** Too slow? Lower the sharpness first; if that is not enough, go flat. */
  private judge(gap: number) {
    if (this.o.force || this.alive < 1) return;
    this.frames.push(gap);
    this.watched += gap;
    if (this.frames.length < 12 || this.watched < 1200) return;
    const median = this.frames.sort((x, y) => x - y)[this.frames.length >> 1];
    this.frames = [];
    this.watched = 0;
    if (median < 30) return;
    if (this.level > 0) {
      this.level = 0;
      this.key.castShadow = false;
      this.resize();
    } else if (median > 48) this.giveUp();
  }

  private giveUp() {
    if (this.dead) return;
    this.o.onGiveUp();
    this.destroy();
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.watcher.disconnect();
    this.off.forEach((f) => f());
    this.scene.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.geometry.dispose();
      for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) { mat.map?.dispose(); mat.dispose(); }
    });
    this.env.dispose();
    this.renderer.dispose();
  }
}
