import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  ASTRA_K,
  ASTRA_PITCH,
  astraMaterials,
  createAstraIsland,
  createAstraWhale,
} from "./harbor-astra";
import type { HarborTarget } from "./harbor-targets";
import { createPaint } from "../voyage/voyage-landmarks";

// The geometry of the island, study and whale is migrated verbatim from
// outputs/Harbor-reuse/scene.js in harbor-astra.ts. Only the drifting memory
// bottle, the distant sailboat, soft broken water foam, bubbles and glows are
// authored here; the ocean behind the transparent canvas is harbor-sea.webp.

type Triple = [number, number, number];
type Point = [number, number];
type Paint = ReturnType<typeof createPaint>;
interface PaintPair {
  enamel: THREE.Material;
  luminous: THREE.Material;
}
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

const tau = Math.PI * 2;
const HALF_WIDTH = 5.35;
const HALF_HEIGHT = HALF_WIDTH / (718 / 419);

// Inverse of the runtime orthographic camera (target Y = 0, pitch = ASTRA_PITCH):
// place a world point so that it projects to the given normalised canvas point.
export function screenToWorld(u: number, v: number, y: number): Triple {
  const x = (u - 0.5) * 2 * HALF_WIDTH;
  const z = (y * Math.cos(ASTRA_PITCH) + (v - 0.5) * 2 * HALF_HEIGHT) / Math.sin(ASTRA_PITCH);
  return [x, y, z];
}

// v3 composition after the 18% island shrink and 12% whale shrink.
const WHALE_SCALE = ASTRA_K * 0.92;
const ISLAND_SCALE: Triple = [ASTRA_K * 0.72, ASTRA_K * 0.72, ASTRA_K * 0.63];
const WHALE_AT = screenToWorld(0.2402, 0.6143, 115 * WHALE_SCALE);
const ISLAND_AT = screenToWorld(0.6867, 0.58, 0);

function tintGeometry(geometry: THREE.BufferGeometry, low: string, high = low): void {
  const positions = geometry.getAttribute("position");
  const start = new THREE.Color(low);
  const end = new THREE.Color(high);
  const color = new THREE.Color();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const min = box ? box.min.y : 0;
  const max = box ? box.max.y : 1;
  const span = Math.max(0.0001, max - min);
  const values = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const t = (positions.getY(i) - min) / span;
    color
      .copy(start)
      .lerp(end, t)
      .toArray(values, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
}

function batch(group: THREE.Group): void {
  const layers = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const child of group.children) child.updateMatrixWorld(true);
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.userData.harborPick === true) return;
    const geometry: THREE.BufferGeometry = part.geometry;
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute("uv");
    flat.applyMatrix4(part.matrixWorld);
    const items = layers.get(part.material) ?? [];
    items.push(flat);
    layers.set(part.material, items);
    if (flat !== geometry) geometry.dispose();
  });
  group.clear();
  for (const [material, pieces] of layers) {
    const merged = mergeGeometries(pieces);
    if (merged) group.add(new THREE.Mesh(merged, material));
    for (const piece of pieces) piece.dispose();
  }
}

interface ModelTools {
  part: (
    geometry: THREE.BufferGeometry,
    color: string,
    at: Triple,
    lit?: boolean,
    high?: string,
  ) => Part;
  box: (color: string, at: Triple, size: Triple, lit?: boolean, high?: string) => Part;
  drum: (
    color: string,
    at: Triple,
    top: number,
    base: number,
    height: number,
    sides?: number,
    lit?: boolean,
    high?: string,
  ) => Part;
  oval: (color: string, at: Triple, radii: Triple, lit?: boolean, high?: string) => Part;
  plate: (
    color: string,
    at: Triple,
    vertices: Point[],
    depth: number,
    bevel?: number,
    lit?: boolean,
    high?: string,
  ) => Part;
}

function tools(parent: THREE.Group, paint: PaintPair): ModelTools {
  const part = (
    geometry: THREE.BufferGeometry,
    color: string,
    at: Triple,
    lit = false,
    high?: string,
  ): Part => {
    tintGeometry(geometry, color, high);
    const mesh = new THREE.Mesh(geometry, lit ? paint.luminous : paint.enamel);
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  };
  const box = (color: string, at: Triple, size: Triple, lit = false, high?: string): Part =>
    part(new THREE.BoxGeometry(...size), color, at, lit, high);
  const drum = (
    color: string,
    at: Triple,
    top: number,
    base: number,
    height: number,
    sides = 24,
    lit = false,
    high?: string,
  ): Part => part(new THREE.CylinderGeometry(top, base, height, sides), color, at, lit, high);
  const oval = (color: string, at: Triple, radii: Triple, lit = false, high?: string): Part => {
    const mesh = part(new THREE.SphereGeometry(1, 24, 16), color, at, lit, high);
    mesh.scale.set(...radii);
    return mesh;
  };
  const plate = (
    color: string,
    at: Triple,
    vertices: Point[],
    depth: number,
    bevel = 0,
    lit = false,
    high?: string,
  ): Part => {
    const shape = new THREE.Shape(vertices.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSegments: 3,
      bevelSize: bevel,
      bevelThickness: bevel,
    });
    geometry.translate(0, 0, -depth / 2);
    return part(geometry, color, at, lit, high);
  };
  return { part, box, drum, oval, plate };
}

const cream = "#fff0d2";
const creamLight = "#fff9e8";

function radialTexture(stops: readonly [number, string][], size = 128): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture(): THREE.CanvasTexture | null {
  return radialTexture([
    [0, "rgba(255,250,210,0.95)"],
    [0.32, "rgba(255,235,155,0.60)"],
    [0.7, "rgba(255,222,140,0.16)"],
    [1, "rgba(255,222,140,0)"],
  ]);
}

function bubbleTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const fill = ctx.createRadialGradient(48, 42, 4, 64, 64, 56);
  fill.addColorStop(0, "rgba(255,255,255,0.28)");
  fill.addColorStop(0.68, "rgba(218,255,255,0.10)");
  fill.addColorStop(0.88, "rgba(240,255,255,0.72)");
  fill.addColorStop(1, "rgba(240,255,255,0)");
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, tau);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.ellipse(46, 40, 9, 5, -0.6, 0, tau);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface Ring {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  squash: number;
  owner: "whale" | "bottle" | "island";
  depth: number;
  offset: number;
}

// A soft brush-like foam strip: tapered ends, variable width and broken alpha
// along its length. Painted into a small canvas once per scene.
function foamTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const w = 256;
  const h = 32;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const thickness = 0.6 + 0.2 * Math.sin(u * 17.3 + 0.6) + 0.14 * Math.sin(u * 41.1 + 2.1);
      const d = Math.abs(2 * v - 1);
      const core = Math.max(0, 1 - d / Math.max(0.08, thickness));
      const edgeFade = Math.min(1, core * 3.4);
      const endFade =
        THREE.MathUtils.smoothstep(u, 0, 0.07) * (1 - THREE.MathUtils.smoothstep(u, 0.93, 1));
      const grain = 0.9 + 0.1 * Math.sin(u * 61 + 1.7) * Math.sin(u * 23 + 0.3);
      const alpha = Math.max(0, Math.min(1, edgeFade * endFade * grain));
      const i = (y * w + x) * 4;
      image.data[i] = 255;
      image.data[i + 1] = 255;
      image.data[i + 2] = 255;
      image.data[i + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function foamRibbon(
  start: number,
  sweep: number,
  radius: number,
  squash: number,
  thickness: number,
  phase: number,
): THREE.BufferGeometry {
  const segments = Math.max(10, Math.ceil(sweep * 16));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = start + t * sweep;
    const taper = Math.pow(Math.sin(Math.PI * t), 0.55);
    const wobble = 0.78 + 0.22 * Math.sin(t * 9.3 + phase);
    const half = thickness * taper * wobble + 0.0026;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const outer = radius + half;
    const inner = Math.max(0.01, radius - half);
    positions.push(ca * outer, 0, sa * outer * squash);
    positions.push(ca * inner, 0, sa * inner * squash);
    uvs.push(t, 0, t, 1);
    if (i < segments) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Soft broken foam ribbons with tapered alpha, merged per owner into one
// draw call. Each owner group breathes as a unit around its own centre with
// the shared foam material opacity; no uniform solid tubes remain.
function addFoamArcs(root: THREE.Group): {
  rings: Ring[];
  material: THREE.MeshBasicMaterial;
} {
  const material = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    map: foamTexture() ?? undefined,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const build = (
    owner: Ring["owner"],
    cx: number,
    cz: number,
    depth: number,
    offset: number,
    specs: readonly {
      radius: number;
      squash: number;
      thickness: number;
      segments: readonly [number, number][];
    }[],
  ): Ring => {
    const pieces: THREE.BufferGeometry[] = [];
    specs.forEach((spec, specIndex) => {
      spec.segments.forEach(([start, sweep], index) => {
        pieces.push(
          foamRibbon(
            start,
            sweep,
            spec.radius,
            spec.squash,
            spec.thickness,
            specIndex * 1.7 + index * 1.37 + spec.radius * 2.9,
          ),
        );
      });
    });
    const merged = pieces.length > 0 ? mergeGeometries(pieces, false) : null;
    for (const piece of pieces) piece.dispose();
    if (!merged) throw new Error("foam merge failed");
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.position.set(cx, 0.02, cz);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, x: cx, z: cz, squash: 0.78, owner, depth, offset };
  };
  const rings: Ring[] = [];
  rings.push(
    build("whale", WHALE_AT[0], WHALE_AT[2] + 0.15, 0.024, 0, [
      {
        radius: 1.12,
        squash: 0.78,
        thickness: 0.044,
        segments: [
          [0.16, 0.92],
          [1.32, 0.62],
          [2.3, 0.86],
          [3.5, 0.8],
          [4.62, 0.7],
          [5.42, 0.42],
        ],
      },
      {
        radius: 1.36,
        squash: 0.78,
        thickness: 0.03,
        segments: [
          [0.7, 0.5],
          [1.95, 0.58],
          [3.12, 0.42],
          [4.24, 0.5],
        ],
      },
    ]),
  );
  const bottleAt = screenToWorld(0.51, 0.78, 0.55);
  rings.push(
    build("bottle", bottleAt[0], bottleAt[2], 0.05, -0.6, [
      {
        radius: 0.78,
        squash: 1.7,
        thickness: 0.046,
        segments: [
          [0.1, 0.95],
          [1.42, 0.72],
          [2.72, 0.84],
          [4.0, 0.62],
          [5.04, 0.44],
        ],
      },
      {
        radius: 0.98,
        squash: 1.7,
        thickness: 0.026,
        segments: [
          [0.42, 0.56],
          [1.5, 0.4],
          [2.96, 0.44],
          [4.32, 0.4],
        ],
      },
    ]),
  );
  rings.push(
    build("island", ISLAND_AT[0], ISLAND_AT[2], 0.012, 0, [
      {
        radius: 1.94,
        squash: 0.72,
        thickness: 0.042,
        segments: [
          [0.08, 0.62],
          [0.92, 0.52],
          [1.72, 0.62],
          [2.66, 0.52],
          [3.5, 0.6],
          [4.4, 0.54],
          [5.24, 0.5],
        ],
      },
      {
        radius: 2.16,
        squash: 0.72,
        thickness: 0.026,
        segments: [
          [0.34, 0.4],
          [1.34, 0.42],
          [2.34, 0.36],
          [3.84, 0.38],
          [4.94, 0.34],
        ],
      },
    ]),
  );
  return { rings, material };
}

function addSailboat(root: THREE.Group, paint: Paint): THREE.Group {
  const boat = new THREE.Group();
  const at = screenToWorld(0.11, 0.39, 0.02);
  boat.position.set(at[0], at[1], at[2]);
  boat.scale.setScalar(0.76);
  const t = tools(boat, paint);
  // Coral hull with a cream gunwale, cream mainsail and warm orange jib,
  // matching the v3 sail colour split.
  t.oval("#dd664c", [0, 0.11, 0], [0.46, 0.115, 0.14], false, "#f39a6b");
  t.box("#fbe6b8", [0, 0.126, 0.02], [0.88, 0.03, 0.1], false, "#fff4d3");
  t.drum(cream, [0, 0.55, 0], 0.02, 0.028, 1.06, 8, false, creamLight);
  t.plate(
    "#fff7e6",
    [0.01, 0.16, 0],
    [
      [0, 0],
      [0, 0.92],
      [-0.34, 0.02],
    ],
    0.03,
    0,
    false,
    "#ffffff",
  );
  t.plate(
    "#ff9a57",
    [-0.01, 0.16, 0],
    [
      [0, 0],
      [0, 0.8],
      [0.3, 0.02],
    ],
    0.03,
    0,
    false,
    "#ffd0a0",
  );
  batch(boat);
  root.add(boat);
  return boat;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Parchment label pattern extracted from outputs/Harbor-reuse/bottle.svg:
// rounded warm paper, orange folds, three ruled lines and a coral heart.
function labelTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 224;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(40, 24, 190, 300);
  grad.addColorStop(0, "#fffde9");
  grad.addColorStop(0.68, "#fff1b0");
  grad.addColorStop(1, "#ffd886");
  ctx.save();
  roundRectPath(ctx, 22, 24, 180, 272, 26);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();
  const shade = ctx.createLinearGradient(150, 0, 204, 0);
  shade.addColorStop(0, "rgba(208,146,92,0)");
  shade.addColorStop(1, "rgba(208,146,92,0.22)");
  ctx.fillStyle = shade;
  ctx.fillRect(140, 16, 72, 300);
  ctx.fillStyle = "#ffbc64";
  ctx.fillRect(16, 282, 200, 42);
  ctx.fillStyle = "#ffd58c";
  ctx.fillRect(16, 282, 200, 6);
  ctx.restore();
  ctx.strokeStyle = "#e08a45";
  ctx.lineWidth = 15;
  ctx.lineCap = "round";
  const lines: readonly [number, number][] = [
    [112, 126],
    [150, 114],
    [188, 88],
  ];
  for (const [y, width] of lines) {
    ctx.beginPath();
    ctx.moveTo(54, y);
    ctx.lineTo(54 + width, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#ff6955";
  ctx.beginPath();
  ctx.arc(114, 242, 17, 0, tau);
  ctx.arc(140, 242, 17, 0, tau);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(98, 250);
  ctx.lineTo(127, 280);
  ctx.lineTo(156, 250);
  ctx.closePath();
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function highlightTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.save();
  ctx.translate(32, 64);
  ctx.scale(0.42, 1);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
  grad.addColorStop(0, "rgba(255,255,255,0.96)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(-160, -160, 320, 320);
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A small curved label patch that hugs the bottle front instead of a flat
// sticker. The glass shell renders over it, keeping the label inside the glass.
function bottleLabelGeometry(
  radius: number,
  span: number,
  top: number,
  bottom: number,
): THREE.BufferGeometry {
  const cols = 14;
  const rows = 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const y = top + (bottom - top) * v;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const a = -span + u * span * 2;
      positions.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
      uvs.push(u, 1 - v);
    }
  }
  for (let i = 0; i < cols; i++) {
    const a = i;
    const b = i + 1;
    const c = i + cols + 1;
    const d = i + cols + 2;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Rounded-shoulder flask rebuilt from bottle.svg. Profile, label, cork, rope,
// star and highlights all stay inside the existing bottle group so the drift,
// sway, pick volume and ripple keep working with the same transforms.
function addBottle(root: THREE.Group): THREE.Group {
  const bottle = new THREE.Group();
  const at = screenToWorld(0.51, 0.78, 0.55);
  bottle.position.set(at[0], at[1], at[2]);
  bottle.scale.setScalar(0.84);
  const body = new THREE.Group();
  body.position.y = -0.092;
  bottle.add(body);

  // Radius scale tuned so the tilted 80x104 css-px silhouette matches v3.
  const RR = 1.08;
  const source: Point[] = [
    [0.0, -0.74],
    [0.3, -0.74],
    [0.4, -0.724],
    [0.462, -0.688],
    [0.486, -0.64],
    [0.5, -0.58],
    [0.5, 0.16],
    [0.492, 0.25],
    [0.47, 0.335],
    [0.428, 0.415],
    [0.36, 0.482],
    [0.282, 0.532],
    [0.222, 0.562],
    [0.198, 0.596],
    [0.194, 0.655],
    [0.194, 0.7],
  ];
  const profile = source.map(([r, y]): Point => [r * RR, y]);
  const lathe = (pts: Point[]): THREE.BufferGeometry =>
    new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)),
      40,
    );

  // 1) Opaque aqua inner body: gradient from deep blue base to light aqua
  //    shoulder with the highlight biased to the upper left.
  const coreSource: Point[] = [
    ...source.map(([r, y]): Point => [r * RR * 0.92, y * 0.985 - 0.005]),
    [0.1, 0.675],
    [0.0, 0.675],
  ];
  const core = lathe(coreSource);
  const corePos = core.getAttribute("position");
  const coreColors = new Float32Array(corePos.count * 3);
  const deep = new THREE.Color("#126a99");
  const aqua = new THREE.Color("#27bdd0");
  const pale = new THREE.Color("#98e9ec");
  const tint = new THREE.Color();
  for (let i = 0; i < corePos.count; i++) {
    const x = corePos.getX(i);
    const y = corePos.getY(i);
    const vertical = THREE.MathUtils.smoothstep(y, -0.7, 0.42);
    const side = THREE.MathUtils.clamp(0.5 - x / (0.54 * 2 * RR), 0, 1);
    const mix = THREE.MathUtils.clamp(vertical * 0.62 + side * 0.5, 0, 1);
    tint.copy(deep).lerp(aqua, THREE.MathUtils.smoothstep(mix, 0, 0.62));
    tint.lerp(pale, THREE.MathUtils.smoothstep(mix, 0.58, 1) * 0.86);
    tint.toArray(coreColors, i * 3);
  }
  core.setAttribute("color", new THREE.BufferAttribute(coreColors, 3));
  const coreMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.04,
  });
  body.add(new THREE.Mesh(core, coreMaterial));

  // 2) Pale glass outline ring (single back-side shell, no double-sided sorting).
  const contour = new THREE.Mesh(
    lathe(profile.map(([r, y]): Point => [r * 1.074 + 0.005, y])),
    new THREE.MeshBasicMaterial({ color: "#2485a3", side: THREE.BackSide }),
  );
  body.add(contour);
  const rimGeometry = lathe(profile.map(([r, y]): Point => [r * 1.046 + 0.003, y]));
  const rim = new THREE.Mesh(
    rimGeometry,
    new THREE.MeshBasicMaterial({ color: "#e9ffff", side: THREE.BackSide }),
  );
  body.add(rim);

  // 3) Parchment label curved onto the front arc, inside the glass shell.
  const labelMap = labelTexture();
  const labelMesh = new THREE.Mesh(
    bottleLabelGeometry(0.5 * RR * 0.99, 0.72, 0.34, -0.62),
    new THREE.MeshBasicMaterial({
      map: labelMap ?? undefined,
      color: labelMap ? "#fffdf4" : "#fff1b0",
      transparent: true,
      alphaTest: 0.45,
      side: THREE.FrontSide,
    }),
  );
  body.add(labelMesh);

  // 4) Bottom caustic glow inside the base.
  const caustic = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 10),
    new THREE.MeshBasicMaterial({
      color: "#a6fff4",
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  caustic.scale.set(0.36 * RR, 0.055, 0.3 * RR);
  caustic.position.set(0, -0.6, 0.02);
  body.add(caustic);

  // 5) Single transparent outer shell. Per-vertex alpha makes the silhouette
  //    edge milky white-cyan while the centre stays clear so the label shows.
  const shell = lathe(profile);
  const shellPos = shell.getAttribute("position");
  const shellColors = new Float32Array(shellPos.count * 4);
  const edgeColor = new THREE.Color("#2fd0e0");
  const rimColor = new THREE.Color("#e6ffff");
  const shellTint = new THREE.Color();
  for (let i = 0; i < shellPos.count; i++) {
    const x = shellPos.getX(i);
    const y = shellPos.getY(i);
    const z = shellPos.getZ(i);
    const radius = Math.hypot(x, z);
    const edge = THREE.MathUtils.smoothstep(Math.abs(x) / Math.max(0.001, radius), 0.42, 1);
    const leftBias = THREE.MathUtils.clamp(-x / Math.max(0.001, radius), 0, 1);
    const bottomRim = THREE.MathUtils.smoothstep(-y, 0.55, 0.74);
    const alpha = THREE.MathUtils.clamp(
      0.035 + edge * 0.55 + leftBias * edge * 0.19 + bottomRim * 0.2,
      0,
      0.88,
    );
    shellTint.copy(edgeColor).lerp(rimColor, 0.1 + edge * 0.82);
    shellColors[i * 4] = shellTint.r;
    shellColors[i * 4 + 1] = shellTint.g;
    shellColors[i * 4 + 2] = shellTint.b;
    shellColors[i * 4 + 3] = alpha;
  }
  shell.setAttribute("color", new THREE.BufferAttribute(shellColors, 4));
  const shellMesh = new THREE.Mesh(
    shell,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );
  shellMesh.renderOrder = 4;
  body.add(shellMesh);
  // Curved white glass strokes that follow the bottle wall like the SVG
  // highlight paths (left shoulder stroke + a shorter right lower stroke).
  const addGlassStroke = (
    arc: readonly [number, number][],
    radius: number,
    opacity: number,
  ): void => {
    const curve = new THREE.CatmullRomCurve3(
      arc.map(
        ([angle, y]) =>
          new THREE.Vector3(Math.sin(angle) * 0.548 * RR, y, Math.cos(angle) * 0.548 * RR),
      ),
    );
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 14, radius * RR, 5, false),
      new THREE.MeshBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    mesh.renderOrder = 5;
    body.add(mesh);
  };
  addGlassStroke(
    [
      [-1.04, 0.2],
      [-1.08, 0.04],
      [-1.04, -0.14],
    ],
    0.02,
    0.9,
  );
  addGlassStroke(
    [
      [0.98, -0.16],
      [1.05, -0.34],
      [1.02, -0.52],
    ],
    0.015,
    0.62,
  );

  // 6) Neck lip, rope coils, hanging rope, star, cork and speckles.
  const glassTrim = new THREE.MeshStandardMaterial({
    color: "#eaffff",
    roughness: 0.3,
    metalness: 0.02,
  });
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.212 * RR, 0.038 * RR, 12, 36), glassTrim);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.705;
  body.add(lip);
  const lipLower = new THREE.Mesh(
    new THREE.TorusGeometry(0.192 * RR, 0.018 * RR, 10, 32),
    new THREE.MeshStandardMaterial({ color: "#d6f6f8", roughness: 0.35 }),
  );
  lipLower.rotation.x = Math.PI / 2;
  lipLower.position.y = 0.66;
  body.add(lipLower);

  const ropeMaterial = new THREE.MeshStandardMaterial({
    color: "#ee9742",
    roughness: 0.55,
    metalness: 0,
  });
  const ropeLight = new THREE.MeshStandardMaterial({
    color: "#ffdb79",
    roughness: 0.5,
    metalness: 0,
  });
  for (const [y, radius, tube, material] of [
    [0.592, 0.208, 0.022, ropeMaterial],
    [0.63, 0.207, 0.02, ropeMaterial],
    [0.607, 0.213, 0.011, ropeLight],
  ] as const) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(radius * RR, tube * RR, 10, 32), material);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = y;
    body.add(coil);
  }
  const hangCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.15 * RR, 0.6, 0.14),
    new THREE.Vector3(0.31 * RR, 0.56, 0.2),
    new THREE.Vector3(0.43 * RR, 0.45, 0.31),
    new THREE.Vector3(0.49 * RR, 0.3, 0.4),
    new THREE.Vector3(0.47 * RR, 0.21, 0.37),
  ]);
  const hang = new THREE.Mesh(
    new THREE.TubeGeometry(hangCurve, 24, 0.02 * RR, 7, false),
    ropeMaterial,
  );
  body.add(hang);

  const starPoints: Point[] = Array.from({ length: 10 }, (_, i) => [
    Math.sin((i * Math.PI) / 5) * 0.215 * (i % 2 ? 0.54 : 1),
    Math.cos((i * Math.PI) / 5) * 0.215 * (i % 2 ? 0.54 : 1),
  ]);
  const starShape = new THREE.Shape(starPoints.map(([x, y]) => new THREE.Vector2(x, y)));
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelSize: 0.016,
    bevelThickness: 0.014,
    bevelSegments: 2,
  });
  starGeo.translate(0, 0, -0.028);
  const starMaterial = new THREE.MeshStandardMaterial({
    color: "#ffb03c",
    emissive: "#ff9b3c",
    emissiveIntensity: 0.16,
    roughness: 0.48,
    metalness: 0.08,
  });
  const star = new THREE.Mesh(starGeo, starMaterial);
  star.position.set(0.47 * RR, 0.17, 0.36);
  star.rotation.z = -0.08;
  body.add(star);
  const starEdgePoints: Point[] = Array.from({ length: 10 }, (_, i) => {
    const r = 0.242 * (i % 2 ? 0.54 : 1);
    return [Math.sin((i * Math.PI) / 5) * r, Math.cos((i * Math.PI) / 5) * r];
  });
  const starEdge = new THREE.Mesh(
    new THREE.ExtrudeGeometry(
      new THREE.Shape(starEdgePoints.map(([x, y]) => new THREE.Vector2(x, y))),
      {
        depth: 0.04,
        bevelEnabled: true,
        bevelSize: 0.014,
        bevelThickness: 0.01,
        bevelSegments: 1,
      },
    ).translate(0, 0, -0.026),
    new THREE.MeshBasicMaterial({ color: "#fff3bf" }),
  );
  starEdge.position.copy(star.position);
  starEdge.position.z -= 0.012;
  starEdge.rotation.z = -0.08;
  body.add(starEdge);
  const starCore = new THREE.Mesh(
    new THREE.ExtrudeGeometry(
      new THREE.Shape(
        Array.from({ length: 10 }, (_, i) => {
          const r = 0.134 * (i % 2 ? 0.54 : 1);
          return new THREE.Vector2(
            Math.sin((i * Math.PI) / 5) * r,
            Math.cos((i * Math.PI) / 5) * r,
          );
        }),
      ),
      {
        depth: 0.014,
        bevelEnabled: true,
        bevelSize: 0.006,
        bevelThickness: 0.006,
        bevelSegments: 1,
      },
    ),
    new THREE.MeshBasicMaterial({ color: "#ffe79f" }),
  );
  starCore.position.copy(star.position);
  starCore.position.z += 0.042;
  starCore.rotation.z = -0.08;
  body.add(starCore);

  const corkGeo = new THREE.CylinderGeometry(0.238 * RR, 0.22 * RR, 0.33, 28, 1);
  const corkPos = corkGeo.getAttribute("position");
  const corkColors = new Float32Array(corkPos.count * 3);
  const corkBase = new THREE.Color("#a55624");
  const corkMid = new THREE.Color("#eeb066");
  const corkTop = new THREE.Color("#ffd08c");
  const corkTint = new THREE.Color();
  for (let i = 0; i < corkPos.count; i++) {
    const t = THREE.MathUtils.clamp((corkPos.getY(i) + 0.165) / 0.33, 0, 1);
    corkTint
      .copy(corkBase)
      .lerp(corkMid, THREE.MathUtils.smoothstep(t, 0.1, 0.72))
      .lerp(corkTop, THREE.MathUtils.smoothstep(t, 0.76, 1));
    corkTint.toArray(corkColors, i * 3);
  }
  corkGeo.setAttribute("color", new THREE.BufferAttribute(corkColors, 3));
  const cork = new THREE.Mesh(
    corkGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 }),
  );
  cork.position.y = 0.855;
  body.add(cork);
  const speckMaterial = new THREE.MeshBasicMaterial({ color: "#9e5630" });
  for (const [sx, sy, ss] of [
    [-0.078, 0.87, 0.034],
    [0.02, 0.935, 0.026],
    [0.092, 0.83, 0.03],
    [-0.032, 0.785, 0.024],
    [0.062, 0.885, 0.018],
  ] as const) {
    const speck = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), speckMaterial);
    speck.position.set(sx * RR, sy, Math.sqrt(Math.max(0, (0.225 * RR) ** 2 - sx * sx * RR * RR)));
    speck.scale.set(ss * 0.9, ss, 0.008);
    body.add(speck);
  }

  // 7) Soft glass highlights (long upper-left streak + small counter glints).
  const hlMap = highlightTexture();
  const addHighlight = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    ry: number,
    opacity: number,
  ): void => {
    const material = new THREE.MeshBasicMaterial({
      map: hlMap ?? undefined,
      color: "#ffffff",
      transparent: true,
      opacity: hlMap ? opacity : 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.renderOrder = 6;
    body.add(mesh);
  };
  addHighlight(0.105, 0.56, -0.335 * RR, 0.09, 0.4 * RR, -0.74, 0.8);
  addHighlight(0.07, 0.22, -0.43 * RR, -0.44, 0.25 * RR, -1.0, 0.68);
  addHighlight(0.06, 0.4, 0.43 * RR, 0.14, 0.27 * RR, 1.02, 0.5);

  root.add(bottle);
  return bottle;
}

export interface Bubble {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  delayMs: number;
  driftX: number;
  size: number;
}

function addBubbles(root: THREE.Group, texture: THREE.CanvasTexture | null): Bubble[] {
  const specs: readonly [number, number, number][] = [
    [0, 0.22, 0.13],
    [90, -0.14, 0.1],
    [180, 0.08, 0.16],
  ];
  return specs.map(([delayMs, driftX, size]) => {
    const material = new THREE.MeshBasicMaterial({
      map: texture ?? undefined,
      color: "#e8ffff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.scale.setScalar(size);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, material, delayMs, driftX, size };
  });
}

function addGlow(
  parent: THREE.Group,
  at: Triple,
  size: number,
  texture: THREE.CanvasTexture | null,
): { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    map: texture ?? undefined,
    color: "#fff5bf",
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
  mesh.position.set(...at);
  parent.add(mesh);
  return { mesh, material };
}

function addProxy(
  parent: THREE.Group,
  material: THREE.Material,
  target: HarborTarget,
  shape: "sphere" | "box",
  at: Triple,
  size: Triple,
): THREE.Mesh {
  const geometry =
    shape === "sphere" ? new THREE.SphereGeometry(1, 16, 12) : new THREE.BoxGeometry(2, 2, 2);
  const proxy = new THREE.Mesh(geometry, material);
  proxy.position.set(...at);
  proxy.scale.set(...size);
  proxy.userData.harborPick = true;
  proxy.userData.harborTarget = target;
  proxy.name = `harbor-pick-${target}`;
  proxy.updateMatrix();
  parent.add(proxy);
  return proxy;
}

function contactTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,0.92)");
  gradient.addColorStop(0.5, "rgba(255,255,255,0.55)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Tight dynamic contact shadow under a floating object. It rides just above
// the reflected water plate and follows the object's own drift.
function addContactShadow(
  root: THREE.Group,
  map: THREE.CanvasTexture | null,
  color: string,
  opacity: number,
): { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    map: map ?? undefined,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  root.add(mesh);
  return { mesh, material };
}

export interface HarborModel {
  root: THREE.Group;
  whale: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  eyes: THREE.Group[];
  eyeRest: THREE.Vector3[];
  flippers: THREE.Group[];
  house: THREE.Group;
  settingsAnchor: THREE.Object3D;
  bottle: THREE.Group;
  boat: THREE.Group;
  picks: THREE.Mesh[];
  targets: Record<HarborTarget, THREE.Group>;
  rings: Ring[];
  foamMaterial: THREE.MeshBasicMaterial;
  bubbles: Bubble[];
  bottleGlow: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial };
  windowGlow: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial };
  whaleShadow: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial };
  bottleShadow: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial };
  boatBaseY: number;
  baseRotation: THREE.Euler;
  tailBaseZ: number;
}

export function createHarborModel(): HarborModel {
  const paint = createPaint(false);
  paint.enamel.roughness = 0.795;
  paint.enamel.metalness = 0;
  const root = new THREE.Group();
  root.name = "harbor-root";
  const picks: THREE.Mesh[] = [];
  const glowMap = glowTexture();
  const bubbleMap = bubbleTexture();

  const mats = astraMaterials();
  const astraIsland = createAstraIsland(mats);
  const island = astraIsland.island;
  island.position.set(...ISLAND_AT);
  island.scale.set(...ISLAND_SCALE);
  root.add(island);
  const house = astraIsland.house;

  const guide = createAstraWhale(mats);
  const whale = guide.whale;
  whale.position.set(...WHALE_AT);
  whale.scale.setScalar(WHALE_SCALE);
  root.add(whale);

  const boat = addSailboat(root, paint);
  const bottle = addBottle(root);
  const foam = addFoamArcs(root);
  const bubbles = addBubbles(root, bubbleMap);
  const bottleGlow = addGlow(root, [0, 0, 0], 2.8, glowMap);
  const windowGlow = addGlow(house, [0, 210, 140], 130, glowMap);

  const contactMap = contactTexture();
  const whaleShadow = addContactShadow(root, contactMap, "#0c4c76", 0.34);
  whaleShadow.mesh.position.set(WHALE_AT[0], 0.022, WHALE_AT[2] + 0.04);
  whaleShadow.mesh.scale.set(1.95, 1.0, 1);
  const bottleAt = screenToWorld(0.51, 0.78, 0.55);
  const bottleShadow = addContactShadow(root, contactMap, "#0b5a76", 0.3);
  bottleShadow.mesh.position.set(bottleAt[0], 0.024, bottleAt[2]);
  bottleShadow.mesh.scale.set(1.05, 0.62, 1);

  // Invisible pick volumes follow each object's own transform, so the raycast
  // shares the camera and geometry of what is on screen.
  const pickMaterial = new THREE.MeshBasicMaterial({ visible: false });
  picks.push(addProxy(whale, pickMaterial, "talk", "sphere", [0, 0, 20], [150, 118, 125]));
  picks.push(addProxy(house, pickMaterial, "settings", "box", [0, 145, 90], [190, 220, 150]));
  picks.push(
    addProxy(bottle, pickMaterial, "memory", "sphere", [0, 0.05, 0.02], [0.6, 0.98, 0.56]),
  );
  const settingsAnchor = new THREE.Object3D();
  settingsAnchor.position.set(...screenToWorld(0.68, 0.32, 1.5));
  root.add(settingsAnchor);

  return {
    root,
    whale,
    head: guide.head,
    tail: guide.tail,
    eyes: guide.eyes,
    eyeRest: guide.eyeRest,
    flippers: guide.flippers,
    house,
    settingsAnchor,
    bottle,
    boat,
    picks,
    targets: { talk: whale, settings: house, memory: bottle },
    rings: foam.rings,
    foamMaterial: foam.material,
    bubbles,
    bottleGlow,
    windowGlow,
    whaleShadow,
    bottleShadow,
    boatBaseY: boat.position.y,
    baseRotation: guide.baseRotation,
    tailBaseZ: guide.tailBaseZ,
  };
}

export { tau };
