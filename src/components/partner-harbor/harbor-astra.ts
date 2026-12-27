import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Direct, typed migration of outputs/Harbor-reuse/scene.js (lines 20-120 and
// 132-181). All geometry below keeps the original 1200x700 screen-unit
// coordinates and colour values; the caller applies the single uniform scale K
// and the confirmed v3 composition transform. Only the renderer, Blob import,
// offscreen export and the 4096 shadow map from the studio script are omitted.

type Triple = [number, number, number];
type Point = [number, number];

export const ASTRA_PITCH = 0.357;
export const ASTRA_SIN = Math.sin(ASTRA_PITCH);
export const ASTRA_COS = Math.cos(ASTRA_PITCH);
export const ASTRA_W = 1200;
export const ASTRA_H = 700;
export const ASTRA_K = 10.7 / ASTRA_W;

// Inverse of the studio orthographic camera: the (x, y) screen point at height h.
export function astraAt(x: number, y: number, h = 0): Triple {
  return [x - ASTRA_W / 2, h, (y - ASTRA_H / 2 + h * ASTRA_COS) / ASTRA_SIN];
}

interface AstraTools {
  group: (parent: THREE.Group, x?: number, y?: number, z?: number) => THREE.Group;
  put: (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
  ) => THREE.Mesh;
  ball: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    flat?: boolean,
  ) => THREE.Mesh;
  tube: (parent: THREE.Group, color: string, pts: readonly Triple[], r: number) => THREE.Mesh;
  box: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    b?: number,
  ) => THREE.Mesh;
  cyl: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r?: number,
    n?: number,
  ) => THREE.Mesh;
  disc: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
  ) => THREE.Mesh;
  tor: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    arc?: number,
  ) => THREE.Mesh;
  slab: (
    parent: THREE.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    points: readonly Point[],
    d: number,
    b?: number,
  ) => THREE.Mesh;
  star: (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    color: string,
  ) => THREE.Mesh;
  shadow: (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    alpha?: number,
    hue?: string,
  ) => THREE.Mesh;
}

// Two shared clay/flat vertex-colour materials reproduce scene.js's roughness
// 0.795 clay and flat accents while keeping the draw-call budget small.
let cachedShadowTexture: THREE.CanvasTexture | null = null;
function shadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTexture) return cachedShadowTexture;
  const ca = document.createElement("canvas");
  ca.width = 128;
  ca.height = 128;
  const ctx = ca.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "#ffffffff");
    grad.addColorStop(0.55, "#ffffff99");
    grad.addColorStop(1, "#ffffff00");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(ca);
  texture.colorSpace = THREE.SRGBColorSpace;
  cachedShadowTexture = texture;
  return texture;
}

let cachedFadeTexture: THREE.CanvasTexture | null = null;
function fadeTexture(): THREE.CanvasTexture {
  if (cachedFadeTexture) return cachedFadeTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    gradient.addColorStop(0, "#ffffffff");
    gradient.addColorStop(0.42, "#ffffff8c");
    gradient.addColorStop(1, "#ffffff00");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 4, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  cachedFadeTexture = texture;
  return texture;
}

// Vertical vertex tint applied after tint() so lathe tiers, bushes and steps
// keep soft baked shading (dark base, lit crown) without any shadow map.
function verticalShade(
  mesh: THREE.Mesh,
  lowFactor: number,
  highFactor: number,
  minY?: number,
  maxY?: number,
): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");
  if (!color) return;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const lo = minY ?? (box ? box.min.y : 0);
  const hi = maxY ?? (box ? box.max.y : 1);
  const span = Math.max(0.0001, hi - lo);
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((position.getY(i) - lo) / span, 0, 1);
    const factor = lowFactor + (highFactor - lowFactor) * t;
    color.setXYZ(i, color.getX(i) * factor, color.getY(i) * factor, color.getZ(i) * factor);
  }
  color.needsUpdate = true;
}

function makeTools(
  clayMat: THREE.Material,
  flatMat: THREE.Material,
  glowMat: THREE.Material,
): AstraTools {
  const tint = (geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry => {
    const c = new THREE.Color(color === "glow" ? "#ffb44c" : color);
    const count = geometry.getAttribute("position").count;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.toArray(values, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
    return geometry;
  };
  const put = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    material: THREE.Material = clayMat,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(tint(geo, color), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const flat = (color: string): THREE.Material => (color === "glow" ? glowMat : flatMat);
  const group = (parent: THREE.Group, x = 0, y = 0, z = 0): THREE.Group => {
    const child = new THREE.Group();
    child.position.set(x, y, z);
    parent.add(child);
    return child;
  };
  return {
    group,
    put: (parent, geo, color, x, y, z) => put(parent, geo, color, x, y, z),
    ball: (parent, color, x, y, z, w, h, d, flat = false) => {
      // Keep 32x20 for the main silhouettes and 16x12 for the small accents.
      const major = Math.max(w, h, d) >= 30;
      const material = color === "glow" ? glowMat : flat ? flatMat : clayMat;
      const mesh = put(
        parent,
        new THREE.SphereGeometry(1, major ? 32 : 20, major ? 20 : 14),
        color,
        x,
        y,
        z,
        material,
      );
      mesh.scale.set(w, h, d);
      return mesh;
    },
    tube: (parent, color, pts, r) =>
      put(
        parent,
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(...v))),
          16,
          r,
          7,
          false,
        ),
        color,
        0,
        0,
        0,
        flat(color),
      ),
    box: (parent, color, x, y, z, w, h, d, b = 2) =>
      put(parent, new RoundedBoxGeometry(w, h, d, b > 3 ? 3 : 2, b), color, x, y, z),
    cyl: (parent, color, x, y, z, w, h, r = w, n = 24) =>
      put(parent, new THREE.CylinderGeometry(w, r, h, n), color, x, y, z),
    disc: (parent, color, x, y, z, r, d) => {
      const mesh = put(parent, new THREE.CylinderGeometry(r, r, d, 32), color, x, y, z);
      mesh.rotation.x = Math.PI / 2;
      return mesh;
    },
    tor: (parent, color, x, y, z, r, d, arc = Math.PI * 2) =>
      put(parent, new THREE.TorusGeometry(r, d, 8, 36, arc), color, x, y, z),
    slab: (parent, color, x, y, z, points, d, b = 3) => {
      const shape = new THREE.Shape(points.map((v) => new THREE.Vector2(...v)));
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: d,
        bevelSize: b,
        bevelThickness: b,
        bevelSegments: 3,
        curveSegments: 8,
      });
      geo.translate(0, 0, -d / 2);
      return put(parent, geo, color, x, y, z);
    },
    star: (parent, x, y, z, r, color) =>
      put(
        parent,
        new THREE.ExtrudeGeometry(
          new THREE.Shape(
            Array.from({ length: 10 }, (_, i): Point => [
              Math.sin((i * Math.PI) / 5) * r * (i % 2 ? 0.54 : 1),
              Math.cos((i * Math.PI) / 5) * r * (i % 2 ? 0.54 : 1),
            ]).map((v) => new THREE.Vector2(...v)),
          ),
          { depth: 3, bevelSize: r * 0.061, bevelThickness: r * 0.061, bevelSegments: 2 },
        ).translate(0, 0, -1.5),
        color,
        x,
        y,
        z,
      ),
    shadow: (parent, x, y, z, w, d, alpha = 0.28, hue = "#5a2a4c") => {
      const material = new THREE.MeshBasicMaterial({
        map: shadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: alpha,
        color: hue,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = -Math.PI / 2;
      parent.add(mesh);
      return mesh;
    },
  };
}

// Keep static sub-groups to one draw call per material family.
function batchStatic(group: THREE.Group): void {
  const layers = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const keep: THREE.Mesh[] = [];
  group.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    if (
      part.material instanceof THREE.MeshBasicMaterial &&
      "map" in part.material &&
      part.material.map
    ) {
      keep.push(part);
      return;
    }
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    geometry.deleteAttribute("uv");
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, part.matrixWorld));
    const list = layers.get(part.material) ?? [];
    list.push(geometry);
    layers.set(part.material, list);
    if (geometry !== part.geometry) part.geometry.dispose();
  });
  if (layers.size === 0) return;
  group.clear();
  for (const [material, pieces] of layers) {
    const merged = mergeGeometries(pieces);
    if (merged) group.add(new THREE.Mesh(merged, material));
    for (const piece of pieces) piece.dispose();
  }
  for (const mesh of keep) group.add(mesh);
}

export interface AstraWhale {
  whale: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  eyes: THREE.Group[];
  eyeRest: THREE.Vector3[];
  flippers: THREE.Group[];
  baseRotation: THREE.Euler;
  tailBaseZ: number;
}

export interface AstraIsland {
  island: THREE.Group;
  house: THREE.Group;
  windowGlowMaterial: THREE.MeshStandardMaterial;
}

export interface AstraMaterials {
  clay: THREE.MeshStandardMaterial;
  flat: THREE.MeshBasicMaterial;
  glow: THREE.MeshStandardMaterial;
}

export function astraMaterials(): AstraMaterials {
  return {
    clay: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.795, metalness: 0 }),
    flat: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glow: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: "#ffab45",
      emissiveIntensity: 0.82,
      roughness: 0.7,
      metalness: 0,
    }),
  };
}

// scene.js lines 41-121: the four organic terraces, seaside study, rounded
// Lathe trees, bushes, stepping stones and nine-plank dock with a life ring.
export function createAstraIsland(mats: AstraMaterials): AstraIsland {
  const t = makeTools(mats.clay, mats.flat, mats.glow);
  const island = t.group(new THREE.Group());
  // Children are already expressed relative to the island centre (824, 415);
  // the caller places and scales this group to the v3 composition.
  const offset = t.group(island);
  const pi = Math.PI;
  const cream = "#fff0d2";
  const wood = "#a5583b";
  const coral = "#fb6648";
  const teal = "#269da7";
  const ink = "#383069";
  const gold = "#ffae32";

  const terraces = t.group(offset);
  const terrace = (c: string, r: number, h: number, y: number, b: number, stretch = 1): void => {
    const coords: Point[] = Array.from({ length: 54 }, (_, i) => {
      const a = (i * pi) / 27;
      const R = (1 + 0.018 * Math.sin(a * 5) + 0.01 * Math.cos(a * 9 + 2)) * r;
      return [R * Math.cos(a), stretch * R * Math.sin(a)];
    });
    const layer = t.slab(terraces, c, 0, y, 0, coords, h, b);
    layer.rotation.x = -pi / 2;
  };
  terrace("#75618b", 303, 20, 4, 14, 0.95);
  terrace("#d78157", 300, 12, 15, 15, 0.95);
  terrace("#ffd38a", 294, 10, 27, 12, 0.949);
  terrace("#61d6a9", 278, 13, 41, 12, 0.929);
  batchStatic(terraces);

  const land = t.group(offset, 0, 59, 0);
  const house = t.group(land, -10, 0, 0);
  house.rotation.y = -0.273;
  const houseStatic = t.group(house);
  // The reflected sea already carries the broad contact tone, so only a tight
  // soft contact shadow stays under the study footprint.
  t.shadow(houseStatic, 4, 0.36, 26, 318, 176, 0.3, "#3f3048");
  // Soft gradient strips just in front of the gable wall fake the eave shadow
  // (darkest at the roof edge, decaying inside ~6-10 css px) without a shadow map.
  const softStrip = (
    parent: THREE.Group,
    color: string,
    a: Point,
    b: Point,
    inward: Point,
    depth: number,
    opacity: number,
    z: number,
  ): void => {
    const nx = inward[0];
    const ny = inward[1];
    const a0: Point = [a[0], a[1]];
    const b0: Point = [b[0], b[1]];
    const a1: Point = [a[0] + nx * depth, a[1] + ny * depth];
    const b1: Point = [b[0] + nx * depth, b[1] + ny * depth];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          a0[0],
          a0[1],
          0,
          b0[0],
          b0[1],
          0,
          b1[0],
          b1[1],
          0,
          a0[0],
          a0[1],
          0,
          b1[0],
          b1[1],
          0,
          a1[0],
          a1[1],
          0,
        ],
        3,
      ),
    );
    geometry.setAttribute(
      "uv",
      new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2),
    );
    const material = new THREE.MeshBasicMaterial({
      map: fadeTexture(),
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = z;
    mesh.renderOrder = 1;
    parent.add(mesh);
  };
  // Soft baked shading on the cream front wall (z = +96): a broad upper falloff
  // plus two layered strips along each gable slope, darkest right at the eave
  // and decaying in ~6-10 css px, mirroring the softened offline render.
  softStrip(houseStatic, "#4b3345", [-139, 286], [139, 286], [0, -1], 165, 0.18, 96.35);
  for (const side of [-1, 1]) {
    softStrip(
      houseStatic,
      "#4a2d3f",
      [side * 0.4, 281.6],
      [side * 137.2, 174.6],
      [-side * 0.61, -0.793],
      22,
      0.42,
      97.3,
    );
    softStrip(
      houseStatic,
      "#4a2d3f",
      [side * 0.4, 279.8],
      [side * 135.4, 172.8],
      [-side * 0.61, -0.793],
      62,
      0.17,
      97.1,
    );
  }
  t.box(houseStatic, wood, 0, 8, 0, 317, 36, 238, 13);
  t.slab(
    houseStatic,
    cream,
    0,
    0,
    0,
    [
      [-139, 23],
      [139, 23],
      [139, 176],
      [0, 283],
      [-139, 176],
    ],
    192,
    9,
  );
  for (const side of [-1, 1]) {
    t.box(houseStatic, "#c7714b", side * 138, 97, 101, 18, 164, 16, 6);
    const roof = t.group(houseStatic, 0, 299, 0);
    roof.rotation.z = -side * 0.674;
    t.box(roof, "#a64930", side * 111, -11, 0, 234, 26, 291, 12);
    for (let j = 0; j < 10; j++) {
      const color = ["#ff6f46", "#ff7d4e", "#f9613a", "#ff7b4c", "#f56a40"][j % 5] ?? "#ff6f46";
      // Rows stop just short of each other (0.6u groove) so no two tile tops
      // overlap on the same plane; the old thin bars sat exactly on y=23 and
      // z-fought in software rasterisers.
      t.box(roof, color, side * 111, 7, 130 - j * 29, 236, 32, 28.4, 14);
      for (let q = 1; q < 4; q++) {
        t.box(roof, "#e75b39", side * (q * 55), 22.4, 130 - j * 29, 2.2, 2, 26.4, 1);
      }
    }
    t.box(roof, "#fff4da", side * 112, -6, 146, 238, 24, 15, 7);
  }
  // Rounded ridge cap row along the top seam: replaces the two sharp tile
  // corners with a soft scalloped crest at the same 17.6% roof height.
  for (let j = 0; j < 10; j++) {
    const cap = ["#ff7f52", "#ff7448", "#ff7a4d", "#f56a40"][j % 4] ?? "#ff7a4d";
    t.box(houseStatic, cap, 0, 308.4, 130 - j * 29, 35, 17, 29.2, 8);
  }
  t.box(houseStatic, "#ce6a51", 88, 254, -52, 49, 128, 48, 7);
  t.box(houseStatic, "#ffd4a3", 88, 315, -52, 64, 20, 64, 7);
  t.box(houseStatic, "#a04a36", 88, 325, -52, 47, 4, 46, 2);
  t.disc(houseStatic, wood, 0, 210, 111, 38, 13);
  t.disc(houseStatic, "glow", 0, 210, 122, 30, 10);
  t.tor(houseStatic, "#ffc56f", 0, 210, 128, 31, 4.5);
  t.box(houseStatic, wood, 0, 210, 132, 6, 61, 6);
  t.box(houseStatic, wood, 0, 210, 132, 60, 6, 6);
  t.box(houseStatic, "#8b5641", -72, 82, 110, 88, 137, 20, 9);
  t.box(houseStatic, teal, -72, 82, 119, 73, 123, 13, 8);
  for (const x of [-94, -72, -50]) t.box(houseStatic, "#268e96", x, 66, 126, 1.4, 78, 1, 1);
  // Inner frame shade along the door head and hinge side, a soft contact band
  // under the door sill and vertical tint on the steps.
  t.box(houseStatic, "#1c7680", -72, 142.4, 125.9, 62, 3.2, 0.8, 0.4);
  t.box(houseStatic, "#1f7f89", -107.6, 82, 125.9, 3, 111, 0.8, 0.4);
  t.box(houseStatic, "#1a6d76", -72, 22.2, 125.9, 62, 2.6, 0.8, 0.4);
  softStrip(houseStatic, "#234c5b", [-108, 148], [-36, 148], [0, -1], 18, 0.24, 126.1);
  t.box(houseStatic, "#98f1e3", -72, 123, 128, 52, 21, 8, 4);
  t.ball(houseStatic, gold, -46, 76, 131, 6, 6, 6);
  t.box(houseStatic, wood, 56, 91, 116, 133, 99, 20, 7);
  t.box(houseStatic, "#633855", 56, 91, 127, 122, 91, 2);
  for (let j = 0; j < 3; j++) {
    let x = 1;
    for (let i = 0; i < 10; i++) {
      const h = 17 + ((i * 17 + j * 7) % 10);
      const c =
        ["#f37f51", "#ffbf50", "#8d6ee2", "#47bcc3", "#ffe3af", "#dc5c50"][
          (i * j + i + j * 3) % 6
        ] ?? "#f37f51";
      const book = t.box(houseStatic, c, x, 49 + j * 29 + h * 0.5, 140, 9, h, 14, 1.4);
      if (i === 8) book.rotation.z = -0.22;
      if (i % 2 === 0) t.box(houseStatic, cream, x, 48 + j * 29 + h * 0.7, 148, 7, 2, 1, 0.4);
      x += 12.1;
    }
    t.box(houseStatic, "#bb6949", 55, 48 + j * 29, 141, 134, 6, 24);
  }
  t.box(houseStatic, "#ffd796", 55, 139, 138, 140, 9, 33, 3);
  softStrip(houseStatic, "#3c2434", [-10, 148], [122, 148], [0, -1], 24, 0.26, 149.2);
  for (let i = 0; i < 10; i++) {
    const slat = t.box(
      houseStatic,
      i % 2 ? cream : "#fc8052",
      -1 + i * 12.7,
      147,
      142,
      14,
      12,
      42,
      5,
    );
    slat.rotation.x = 0.32;
  }
  for (const x of [-129, 129]) {
    t.box(houseStatic, wood, x, 125, 124, 7, 30, 20);
    t.ball(houseStatic, "glow", x, 118, 141, 10, 13, 10);
    t.cyl(houseStatic, ink, x, 134, 141, 6, 11, 14);
  }
  for (let j = 0; j < 3; j++) {
    const step = t.box(houseStatic, "#ecaa72", -73, 4 + j * 7, 164 - 18 * j, 100, 12, 26, 4);
    verticalShade(step, 0.82, 1.05);
  }
  batchStatic(houseStatic);

  const tree = (x: number, z: number, h: number, n: number): void => {
    const p = t.group(land, x, 0, z);
    const treeStatic = t.group(p);
    t.shadow(treeStatic, 0, 1, 0, h * 0.62, h * 0.48, 0.34, "#225c6f");
    t.cyl(treeStatic, wood, 0, h * 0.176, 0, h * 0.041, h * 0.37, h * 0.059, 16);
    const colors = [
      ["#13667a", "#198b7c", "#43b88f"],
      ["#1b8893", "#2faba2", "#5bd9ac"],
      ["#106d77", "#2d9588", "#5cc594"],
    ][n] ?? ["#13667a", "#198b7c", "#43b88f"];
    for (let j = 0; j < 3; j++) {
      const r = h * (0.249 - j * 0.048);
      const points: Point[] = [
        [0.001, 0],
        [r * 0.8, 0],
        [r * 0.962, h * 0.022],
        [r, h * 0.052],
        [r * 0.94, h * 0.096],
        [r * 0.299, h * 0.383],
        [r * 0.078, h * 0.429],
        [0.001, h * 0.431],
      ];
      const tier = t.put(
        treeStatic,
        new THREE.LatheGeometry(
          points.map((pt) => new THREE.Vector2(...pt)),
          20,
        ),
        colors[j] ?? "#2faba2",
        0,
        h * (0.144 + 0.21 * j),
        0,
      );
      verticalShade(tier, 0.72, 1.06, 0, h * 0.431);
    }
    batchStatic(treeStatic);
  };
  tree(-201, -45, 208, 1);
  tree(-254, -11, 141, 2);
  tree(179, -82, 273, 0);
  tree(248, -16, 191, 1);
  tree(227, 76, 146, 2);

  const lawn = t.group(land);
  const bushes: readonly [number, number, number][] = [
    [-192, 81, 37],
    [-158, 102, 26],
    [152, 131, 42],
    [189, 103, 28],
    [211, 107, 15],
    [-223, 72, 21],
    [123, 169, 16],
    [-34, 202, 19],
  ];
  for (const [x, z, r] of bushes) {
    t.shadow(lawn, x, 1, z, r * 2.1, r * 1.85, 0.26, "#2a8463");
    const bush = t.ball(lawn, "#50b76c", x, 5, z, r, r * 0.904, r);
    verticalShade(bush, 0.74, 1.06);
    for (let j = 0; j < 3; j++) {
      t.ball(
        lawn,
        j % 2 ? "#ff9853" : "#ffda63",
        x + Math.sin(j * 6.73) * r * 0.71,
        r * 0.79 - j * 3,
        z + j * r * 0.22,
        5,
        5,
        5,
      );
    }
  }
  for (let j = 0; j < 6; j++) {
    t.ball(lawn, j % 2 ? "#ffe3ab" : "#f3c980", -110 + 4 * j * j, 1, 135 + 18 * j, 22, 4, 12);
  }
  const shoreRocks: readonly [number, number, number][] = [
    [-271, 150, 25],
    [-237, 190, 14],
    [263, 168, 31],
    [295, 113, 19],
    [164, 259, 16],
  ];
  for (const [x, z, r] of shoreRocks) {
    const rock = t.ball(offset, "#9986a5", x, 4, z, r * 1.2, r, r);
    verticalShade(rock, 0.78, 1.04);
  }
  batchStatic(lawn);

  const dock = t.group(offset, 32, 0, 210);
  dock.rotation.y = 0.215;
  const dockStatic = t.group(dock);
  for (let j = 0; j < 9; j++) {
    t.box(dockStatic, "#964d43", 0, 42, j * 32, 137, 15, 30, 4);
    const plank = t.box(
      dockStatic,
      ["#f9b970", "#ffc687", "#e89958"][j % 3] ?? "#ffc687",
      0,
      52,
      j * 32,
      147,
      15,
      29,
      4,
    );
    verticalShade(plank, 0.86, 1.04);
  }
  for (const x of [-69, 69]) {
    for (const z of [20, 132, 261]) {
      t.cyl(dockStatic, wood, x, 37, z, 10, 104, 12);
      t.cyl(dockStatic, "#ffca81", x, 90, z, 12, 6, 12);
      for (const i of [69, 75]) t.cyl(dockStatic, cream, x, i, z, 12, 5, 12);
    }
  }
  const ring = t.group(dockStatic, 71, 48, 276);
  ring.rotation.y = -0.229;
  ring.rotation.z = 0.5;
  t.tor(ring, coral, 0, 0, 0, 31, 10);
  for (let i = 0; i < 4; i++) {
    const band = t.tor(ring, "#fff4dc", 0, 0, 0, 31, 10.6, 0.55);
    band.rotation.z = (i * pi) / 2;
  }
  batchStatic(dockStatic);

  return { island, house, windowGlowMaterial: mats.glow };
}

// scene.js lines 132-181: the boundary-curved whale body with exact blue/cream
// vertex tints, folded paper hat and star pin, separate gaze eyes, flippers and
// two-fluke tail. Kept under their own pivots for the existing motion rig.
export function createAstraWhale(mats: AstraMaterials): AstraWhale {
  const t = makeTools(mats.clay, mats.flat, mats.glow);
  const whale = new THREE.Group();
  whale.name = "harbor-whale";
  const body = t.group(whale);
  const head = t.group(body);
  const staticHead = t.group(head);

  const segU = 100;
  const segV = 80;
  const skin = new THREE.SphereGeometry(1, segU, segV);
  const pos = skin.getAttribute("position");
  const tints: number[] = [];
  const blueLow = new THREE.Color("#187fd2");
  const blueHigh = new THREE.Color("#52e8ff");
  const bellyLow = new THREE.Color("#c1f2ff");
  const bellyHigh = new THREE.Color("#fff8e9");
  const bellyShade = new THREE.Color("#bccbdd");
  for (let i = 0; i < pos.count; i++) {
    const u = ((i % (segU + 1)) / segU) * Math.PI * 2;
    const j = Math.floor(i / (segU + 1));
    const bound = Math.PI / 2 + 0.46 - 0.473 * Math.sin(u) + 0.46 * Math.cos(u) ** 2;
    const v =
      j < 40 ? ((bound - 0.004) * j) / 39 : Math.PI - ((Math.PI - bound - 0.004) * (80 - j)) / 40;
    const y = Math.cos(v);
    const x = -Math.cos(u) * Math.sin(v);
    const z = Math.sin(u) * Math.sin(v);
    pos.setXYZ(i, x * 142 * (1 - 0.071 * y), y * 113, z * 118);
    const c =
      j < 40
        ? blueLow.clone().lerp(blueHigh, THREE.MathUtils.smoothstep(y, -0.455, 0.96))
        : bellyLow
            .clone()
            .lerp(bellyHigh, THREE.MathUtils.smoothstep(y, -1, -0.55))
            .multiplyScalar(1.28);
    // Cool soft shadow where the belly meets the waterline (no hard edge).
    const waterline = THREE.MathUtils.smoothstep(-y, 0.56, 0.995);
    if (waterline > 0) {
      c.lerp(bellyShade, 0.28 * waterline).multiplyScalar(1 - 0.02 * waterline);
    }
    tints.push(...c.toArray());
  }
  skin.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  skin.computeVertexNormals();
  staticHead.add(new THREE.Mesh(skin, mats.clay));

  const flippers: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const fin = t.group(body, side * 124, -34, 25);
    fin.rotation.z = -side * 0.368;
    t.ball(fin, "#1eafd6", side * 28, 0, 10, 52, 17, 26);
    flippers.push(fin);
    const cheek = t.ball(staticHead, "#ff9995", side * 72, -9, 102, 16, 6.3, 3, true);
    cheek.rotation.y = side * 0.544;
  }
  const tail = t.group(body, -113, -12, -35);
  tail.rotation.z = -0.173;
  t.ball(tail, "#188ecc", -27, 16, 0, 61, 23, 26).rotation.z = -0.475;
  for (const side of [-1, 1]) {
    t.ball(tail, "#20bce0", side * 18 - 82, side * 5 + 54, -4, 43, 18, 23).rotation.z =
      side * 0.901 - 0.273;
  }

  const hat = t.group(staticHead, -13, 108, -2);
  hat.rotation.y = -0.252;
  hat.rotation.z = 0.126;
  t.slab(
    hat,
    "#d2ddf4",
    0,
    0,
    -3,
    [
      [-78, 0],
      [82, 0],
      [-9, 75],
    ],
    62,
    2,
  );
  t.slab(
    hat,
    "#fff9f1",
    0,
    0,
    29,
    [
      [-79, 4],
      [-9, 75],
      [-5, 4],
    ],
    5,
    1.5,
  );
  t.slab(
    hat,
    "#b8d6f3",
    0,
    0,
    29,
    [
      [-3, 3],
      [-6, 73],
      [78, 5],
    ],
    5,
    1.4,
  );
  t.slab(
    hat,
    "#fff9ef",
    0,
    0,
    8,
    [
      [-69, -9],
      [73, -9],
      [90, 21],
      [-90, 21],
    ],
    79,
    2,
  );
  t.box(hat, "#7acfff", 0, -3, 50, 140, 5, 3, 1);
  t.star(hat, 33, 9, 54, 17, "#ffae32");

  t.tube(
    staticHead,
    "#1a2951",
    [
      [-21, -13, 116],
      [-11, -23, 116],
      [0, -26, 116],
      [12, -22, 116],
      [20, -13, 116],
    ],
    3.96,
  );
  for (const side of [-1, 1]) {
    t.ball(staticHead, "#1a2951", side * 20, -13, 116, 4, 4, 4, true);
  }
  batchStatic(staticHead);

  const eyes: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const eye = t.group(head, side * 51, 12, 110);
    eye.rotation.y = side * 0.324;
    t.ball(eye, "#122348", 0, 0, 0, 13.5, 16.6, 12.5);
    t.ball(eye, "#fcffff", -2.9, 5.4, 11.45, 4.21, 4.46, 2.8, true);
    t.ball(eye, "#99e3ff", 4, -5, 11.28, 1.93, 1.93, 2, true);
    batchStatic(eye);
    eyes.push(eye);
  }

  const baseRotation = new THREE.Euler(-ASTRA_PITCH + 0.052, 0.29, 0.058, "XYZ");
  whale.rotation.copy(baseRotation);
  return {
    whale,
    head,
    tail,
    eyes,
    eyeRest: eyes.map((eye) => eye.position.clone()),
    flippers,
    baseRotation,
    tailBaseZ: tail.rotation.z,
  };
}
