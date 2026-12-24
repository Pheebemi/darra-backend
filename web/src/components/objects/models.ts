import * as THREE from "three";
import { TICKET, discShine, pageEdge, ticketBack } from "./art";

// The three objects, built from plain geometry in code. Each is about one unit
// wide and centred on its own origin; the stage places and sizes them.

export interface Model {
  root: THREE.Group;
  /** Size when closed, used to line up with the flat version on the page. */
  size: { w: number; h: number };
  /** 0 = at rest, 1 = fully torn / opened / slid out. */
  act(amount: number): void;
  wear(maps: THREE.Texture[]): void;
  tick?(dt: number): void;
}

// Printed surfaces keep only a little shine: full reflections lay a grey film
// over the seller's cover and change its colours.
const paper = (o: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ roughness: 0.62, metalness: 0, specularIntensity: 0.15, ...o });

function swap(mat: THREE.MeshStandardMaterial, map: THREE.Texture) {
  if (mat.map && mat.map !== map) mat.map.dispose();
  const first = !mat.map;
  mat.map = map;
  if (first) mat.needsUpdate = true;
}

/**
 * A thin board with rounded corners and three material slots: front, back,
 * edge. ExtrudeGeometry gives both faces the same slot and unusable UVs, so
 * both are rebuilt here.
 */
function slab(w: number, h: number, d: number, r: { left: number; right: number }) {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r.left, y);
  s.lineTo(x + w - r.right, y);
  s.absarc(x + w - r.right, y + r.right, r.right, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r.right);
  s.absarc(x + w - r.right, y + h - r.right, r.right, 0, Math.PI / 2);
  s.lineTo(x + r.left, y + h);
  s.absarc(x + r.left, y + h - r.left, r.left, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r.left);
  s.absarc(x + r.left, y + r.left, r.left, Math.PI, Math.PI * 1.5);

  const made = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 6 });
  const src = made.index ? made.toNonIndexed() : made;
  const pos = src.getAttribute("position");
  const nor = src.getAttribute("normal");
  const faces: number[][] = [[], [], []];
  for (let i = 0; i < pos.count; i += 3) {
    const nz = nor.getZ(i);
    faces[nz > 0.9 ? 0 : nz < -0.9 ? 1 : 2].push(i);
  }
  const P: number[] = [];
  const N: number[] = [];
  const U: number[] = [];
  const out = new THREE.BufferGeometry();
  faces.forEach((tris, slot) => {
    out.addGroup(P.length / 3, tris.length * 3, slot);
    for (const t of tris) for (let i = t; i < t + 3; i++) {
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i) - d / 2);
      N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      const u = (pos.getX(i) - x) / w;
      U.push(slot === 1 ? 1 - u : u, (pos.getY(i) - y) / h);
    }
  });
  out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  made.dispose();
  return out;
}

export function makeTicket(): Model {
  const H = TICKET.h;
  const tear = TICKET.tear;
  const tearY = -H / 2 + tear;
  const root = new THREE.Group();

  const back = ticketBack();
  back.wrapS = THREE.RepeatWrapping;
  back.repeat.x = -1;
  const cut = { alphaTest: 0.5, alphaToCoverage: true } as const;
  const front = paper({ ...cut, roughness: 0.5 });
  const rear = paper({ ...cut, map: back, side: THREE.BackSide });

  // A slight curl, so light rolls across the paper as it turns.
  const curl = (y: number) => -0.085 * (y / (H / 2)) ** 2;
  const part = (y0: number, y1: number, pivotY: number, pivotX: number) => {
    const h = y1 - y0;
    const g = new THREE.PlaneGeometry(1, h, 1, 18);
    const p = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + (y0 + y1) / 2;
      uv.setY(i, (y + H / 2) / H);
      p.setXYZ(i, p.getX(i) - pivotX, y - pivotY, curl(y) - curl(pivotY));
    }
    g.computeVertexNormals();
    const group = new THREE.Group();
    group.position.set(pivotX, pivotY, curl(pivotY));
    group.add(new THREE.Mesh(g, front), new THREE.Mesh(g, rear));
    root.add(group);
    return group;
  };
  part(tearY, H / 2, 0, 0);
  const stub = part(-H / 2, tearY, tearY, -0.5);
  const home = stub.position.clone();

  return {
    root,
    size: { w: 1, h: H },
    act(a) {
      // Tears from the right, hinged on the last bit still holding at the left.
      stub.rotation.set(-0.35 * a, 0, -0.3 * a);
      stub.position.set(home.x + 0.03 * a, home.y - 0.055 * a, home.z + 0.06 * a);
    },
    wear([map]) { swap(front, map); },
  };
}

export function makeBook(): Model {
  const W = 1;
  const H = 1.5;
  const T = 0.17;
  const board = 0.018;
  const root = new THREE.Group();

  const edge = paper({ color: "#2A2BD8" });
  const inside = paper({ color: "#DDE8FF" });
  const front = paper({ roughness: 0.42 });
  const cloth = paper({ color: "#363AF5", roughness: 0.55 });
  const page = paper({ roughness: 0.85 });
  const sheet = paper({ color: "#F6F7FF", roughness: 0.9, side: THREE.DoubleSide });
  const lines = pageEdge();
  lines.repeat.set(1, 1);
  const sides = paper({ map: lines, roughness: 0.9 });

  const r = { left: 0.004, right: 0.022 };
  const back = new THREE.Mesh(slab(W, H, board, r), [inside, cloth, edge]);
  back.position.z = -T / 2 + board / 2;

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(T / 2, T / 2, H, 20, 1, true, Math.PI, Math.PI), cloth);
  spine.scale.x = 0.34;
  spine.position.x = -W / 2 + 0.004;

  const inset = 0.028;
  const blockT = T - board * 2;
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(W - inset, H - inset * 2, blockT),
    [sides, sides, sides, sides, page, page],
  );
  block.position.x = -inset / 2;

  const hinge = (z: number) => {
    const g = new THREE.Group();
    g.position.set(-W / 2, 0, z);
    root.add(g);
    return g;
  };
  const lid = hinge(T / 2 - board / 2);
  const coverMesh = new THREE.Mesh(slab(W, H, board, r), [front, inside, edge]);
  coverMesh.position.x = W / 2;
  lid.add(coverMesh);

  // Loose pages that follow the cover, each a little less than the last.
  const sheetGeo = new THREE.PlaneGeometry(W - inset, H - inset * 2);
  sheetGeo.translate((W - inset) / 2, 0, 0);
  const leaves = [0.62, 0.36, 0.16].map((k, i) => {
    const g = hinge(T / 2 - board - 0.001 - i * 0.002);
    g.add(new THREE.Mesh(sheetGeo, sheet));
    return { g, k };
  });
  root.add(back, spine, block);

  return {
    root,
    size: { w: W, h: H },
    act(a) {
      const open = -2.1 * a;
      lid.rotation.y = open;
      leaves.forEach(({ g, k }) => { g.rotation.y = open * k * Math.min(1, a * 2.2); g.visible = a > 0.03; });
      root.children.forEach((c) => { c.position.x = (c.userData.x ??= c.position.x) + 0.16 * a; });
    },
    wear([map, title]) { swap(front, map); swap(page, title); },
  };
}

/** For files with no better shape: a print mounted on a thin board. */
export function makeCard(): Model {
  const root = new THREE.Group();
  const front = paper({ roughness: 0.4 });
  const back = paper({ color: "#5465FF", roughness: 0.5 });
  const edge = paper({ color: "#DDE8FF" });
  root.add(new THREE.Mesh(slab(1, 1.25, 0.035, { left: 0.045, right: 0.045 }), [front, back, edge]));
  return { root, size: { w: 1, h: 1.25 }, act() {}, wear([map]) { swap(front, map); } };
}

export function makeDisc(): Model {
  const root = new THREE.Group();
  const front = paper({ roughness: 0.38 });
  const card = paper({ color: "#363AF5", roughness: 0.5 });
  const edge = paper({ color: "#C2D4FF" });
  const d = 0.012;
  const gap = 0.02;
  const r = { left: 0.008, right: 0.008 };
  const sleeve = new THREE.Group();
  const face = new THREE.Mesh(slab(1, 1, d, r), [front, card, edge]);
  face.position.z = gap / 2 + d / 2;
  const rear = new THREE.Mesh(slab(1, 1, d, r), [card, card, edge]);
  rear.position.z = -gap / 2 - d / 2;
  const strip = (w: number, h: number, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, gap), edge);
    m.position.set(x, y, 0);
    return m;
  };
  sleeve.add(face, rear, strip(1, 0.008, 0, 0.496), strip(1, 0.008, 0, -0.496), strip(0.008, 1, -0.496, 0));

  const vinyl = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25 });
  const rim = new THREE.MeshStandardMaterial({ color: "#0E1138", roughness: 0.35 });
  const geo = new THREE.CylinderGeometry(0.475, 0.475, 0.01, 72);
  geo.rotateX(Math.PI / 2);
  const platter = new THREE.Mesh(geo, [rim, vinyl, vinyl]);
  const shine = new THREE.Mesh(
    new THREE.CircleGeometry(0.475, 64),
    new THREE.MeshBasicMaterial({ map: discShine(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  shine.position.z = 0.0062;
  const record = new THREE.Group();
  record.add(platter, shine);
  root.add(record, sleeve);

  return {
    root,
    size: { w: 1, h: 1 },
    act(a) {
      record.position.x = 0.5 * a;
      record.visible = a > 0.01;
      root.children.forEach((c) => { if (c === sleeve) c.position.x = -0.22 * a; });
      record.position.x -= 0.22 * a;
    },
    wear([map, label]) { swap(front, map); swap(vinyl, label); },
    tick(dt) { platter.rotation.z -= dt * 1.9; },
  };
}
