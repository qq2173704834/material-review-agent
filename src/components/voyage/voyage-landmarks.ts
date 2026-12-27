import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { VoyageScenePoint } from "./voyage-3d";

type Triple = [number, number, number];
type Point = [number, number];
const tau = Math.PI * 2;
const ink = "#27315f";
const trim = "#345581";
const pearl = "#fff2cc";
const gold = "#ffb44b";
const vermilion = "#ff6048";
interface Paint {
  enamel: THREE.MeshStandardMaterial;
  luminous: THREE.MeshBasicMaterial;
  glass: string;
}

// Bake only rigid parts together. Each island keeps its own transform and raycast ID.
export function createPaint(night: boolean): Paint {
  return {
    enamel: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.69,
      metalness: 0.02,
    }),
    luminous: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: night ? "#ffd494" : "#60cdf0",
  };
}

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
function batch(group: THREE.Group): void {
  const layers = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const child of group.children) child.updateMatrixWorld(true);
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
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
    group.add(new THREE.Mesh(mergeGeometries(pieces), material));
    for (const part of pieces) part.dispose();
  }
}

function colors(geometry: THREE.BufferGeometry, low: string, high = low): void {
  const positions = geometry.getAttribute("position");
  const start = new THREE.Color(low),
    end = new THREE.Color(high),
    color = new THREE.Color();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const values = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const t = (positions.getY(i) - min.y) / Math.max(0.0001, max.y - min.y);
    color
      .copy(start)
      .lerp(end, t)
      .toArray(values, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
}

interface ModelTools {
  part: (
    geometry: THREE.BufferGeometry,
    color: string,
    at: Triple,
    lit?: boolean,
    high?: string,
  ) => Part;
  box: (color: string, at: Triple, size: Triple, lit?: boolean) => Part;
  drum: (
    color: string,
    at: Triple,
    top: number,
    base: number,
    height: number,
    sides?: number,
    lit?: boolean,
  ) => Part;
  oval: (color: string, at: Triple, radii: Triple, lit?: boolean) => Part;
  plate: (
    color: string,
    at: Triple,
    vertices: Point[],
    depth: number,
    bevel?: number,
    lit?: boolean,
  ) => Part;
  rod: (color: string, a: Triple, b: Triple, radius: number, lit?: boolean) => Part;
}
function tools(parent: THREE.Group, paint: Paint): ModelTools {
  const part = (
    g: THREE.BufferGeometry,
    color: string,
    at: Triple,
    lit = false,
    high?: string,
  ): Part => {
    colors(g, color, high);
    const mesh = new THREE.Mesh(g, lit ? paint.luminous : paint.enamel);
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  };
  const box = (c: string, at: Triple, size: Triple, lit = false): Part =>
    part(new THREE.BoxGeometry(...size), c, at, lit);
  const drum = (
    c: string,
    at: Triple,
    top: number,
    base: number,
    h: number,
    sides = 20,
    lit = false,
  ): Part => part(new THREE.CylinderGeometry(top, base, h, sides), c, at, lit);
  const oval = (c: string, at: Triple, radii: Triple, lit = false): Part => {
    const mesh = part(new THREE.SphereGeometry(1, 14, 10), c, at, lit);
    mesh.scale.set(...radii);
    return mesh;
  };
  const plate = (
    c: string,
    at: Triple,
    vertices: Point[],
    depth: number,
    bevel = 0,
    lit = false,
  ): Part => {
    const shape = new THREE.Shape(vertices.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
    });
    g.translate(0, 0, -depth / 2);
    return part(g, c, at, lit);
  };
  const rod = (c: string, a: Triple, b: Triple, r: number, lit = false): Part => {
    const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const mesh = drum(
      c,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      r,
      r,
      axis.length(),
      8,
      lit,
    );
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    return mesh;
  };
  return { part, box, drum, oval, plate, rod };
}
function groupAt(parent: THREE.Group, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

type Theme = "book" | "target" | "headphones" | "pencil" | "clock" | "gable";
const themeRules: { pattern: RegExp; theme: Theme }[] = [
  { pattern: /听力|听写/u, theme: "headphones" },
  { pattern: /模拟|冲刺|模考/u, theme: "clock" },
  { pattern: /写作|作文/u, theme: "pencil" },
  { pattern: /基础|入门|阅读|精读|泛读/u, theme: "book" },
  { pattern: /专项|强化|训练/u, theme: "target" },
];
function themeFor(point: VoyageScenePoint): Theme {
  return point.merged
    ? "gable"
    : (themeRules.find((rule) => rule.pattern.test(point.name))?.theme ?? "gable");
}

function addLibrary(parent: THREE.Group, paint: Paint): void {
  const { box, plate } = tools(parent, paint);
  box(trim, [0, 0.06, 0], [1.19, 0.12, 0.69]);
  box(pearl, [0, 0.29, 0], [1.08, 0.39, 0.58]);
  box("#20617d", [0, 0.33, 0.294], [1.03, 0.35, 0.026]);
  for (const x of [-0.39, -0.13, 0.13, 0.39]) {
    plate(
      paint.glass,
      [x, 0.29, 0.316],
      [
        [-0.081, -0.135],
        [0.081, -0.135],
        [0.081, 0.06],
        [0.051, 0.118],
        [0, 0.136],
        [-0.051, 0.118],
        [-0.081, 0.06],
      ],
      0.014,
      0,
      true,
    );
    box("#98565a", [x, 0.28, 0.33], [0.17, 0.02, 0.02]);
  }
  for (const x of [-0.52, -0.26, 0, 0.26, 0.52]) box(pearl, [x, 0.31, 0.34], [0.052, 0.41, 0.078]);
  box("#1f5373", [0, 0.51, 0], [1.22, 0.095, 0.735]);
  box("#2a99a0", [0, 0.573, 0], [1.255, 0.05, 0.755]);
  // Stand the book on its spine. Separate bevels catch light along the page edges.
  const cover = groupAt(parent, 0, 0.663, 0.093);
  cover.rotation.x = -0.19;
  const book = tools(cover, paint);
  for (const side of [-1, 1]) {
    const mirror = (coords: Point[]): Point[] => coords.map(([x, y]) => [x * side, y]);
    book.plate(
      "#ac4255",
      [0, 0, -0.036],
      mirror([
        [0, -0.022],
        [0.633, 0.093],
        [0.633, 0.587],
        [0.282, 0.577],
        [0, 0.442],
      ]),
      0.131,
      0.014,
    );
    book.plate(
      "#ffbc72",
      [0, 0, 0.047],
      mirror([
        [0, 0.046],
        [0.596, 0.133],
        [0.596, 0.61],
        [0.322, 0.592],
        [0, 0.452],
      ]),
      0.064,
      0.009,
    );
    book.plate(
      "#fff5cb",
      [0, 0, 0.108],
      mirror([
        [0.012, 0.078],
        [0.175, 0.133],
        [0.361, 0.181],
        [0.571, 0.157],
        [0.571, 0.63],
        [0.351, 0.652],
        [0.171, 0.611],
        [0.012, 0.533],
      ]),
      0.06,
      0.007,
      true,
    );
    for (const y of [0.32, 0.417, 0.514]) {
      const length = y === 0.32 ? 0.318 : 0.458;
      book.rod(
        "#d69b55",
        [side * 0.119, y - 0.035, 0.152],
        [side * length, y + 0.019, 0.152],
        0.013,
      );
    }
  }
  book.plate(
    vermilion,
    [0.158, 0.083, 0.186],
    [
      [-0.046, 0.32],
      [0.046, 0.331],
      [0.046, -0.096],
      [0, -0.053],
      [-0.046, -0.112],
    ],
    0.02,
  );
}
function addTrainingHall(parent: THREE.Group, paint: Paint, headphones: boolean): void {
  const { drum, box, oval, part, plate, rod } = tools(parent, paint);
  drum(ink, [0, 0.068, 0], 0.52, 0.596, 0.136, 12);
  drum(paint.glass, [0, 0.152, 0], 0.547, 0.556, 0.087, 12, true);
  drum(trim, [0, 0.241, 0], 0.564, 0.552, 0.092, 12);
  for (const x of [-0.38, -0.147, 0.147, 0.38]) {
    const z = Math.sqrt(0.548 ** 2 - x * x);
    box(ink, [x, 0.153, z], [0.031, 0.113, 0.052]).rotation.y = Math.atan2(x, z);
  }
  if (headphones) {
    part(new THREE.TorusGeometry(0.535, 0.095, 10, 30, Math.PI), gold, [0, 0.71, 0]);
    part(new THREE.TorusGeometry(0.458, 0.056, 8, 24, Math.PI), ink, [0, 0.71, 0]);
    for (const side of [-1, 1]) {
      oval(ink, [side * 0.405, 0.556, 0.01], [0.15, 0.3, 0.217]);
      oval("#8663eb", [side * 0.526, 0.56, 0.025], [0.162, 0.276, 0.226]);
      oval(gold, [side * 0.589, 0.56, 0.166], [0.085, 0.134, 0.084]);
    }
    for (let i = -2; i <= 2; i++)
      box(
        "#a0fff0",
        [i * 0.082, 0.57, 0.2],
        [0.043, [0.14, 0.305, 0.45, 0.238, 0.12][i + 2]!, 0.05],
        true,
      );
    return;
  }
  for (const side of [-1, 1])
    rod("#99494c", [side * 0.364, 0.215, 0.16], [side * 0.18, 0.75, 0], 0.05);
  const target = groupAt(parent, 0, 0.858, 0.043);
  target.rotation.x = -0.247;
  const board = tools(target, paint);
  const dial = (r: number, z: number, c: string, d: number, lit = false): void => {
    const disc = board.drum(c, [0, 0, z], r, r, d, 48, lit);
    disc.geometry.rotateX(Math.PI / 2);
    if (lit && c !== "#fff6d9") colors(disc.geometry, "#cc2450", "#ff6541");
  };
  dial(0.597, -0.054, ink, 0.235);
  dial(0.59, 0.039, gold, 0.085);
  dial(0.544, 0.083, "#ed3947", 0.028, true);
  dial(0.431, 0.104, "#fff6d9", 0.018, true);
  dial(0.315, 0.126, "#f43e4e", 0.03, true);
  dial(0.199, 0.145, "#fff6d9", 0.018, true);
  dial(0.104, 0.164, "#e42c45", 0.029, true);
  board.rod(ink, [0, 0, 0.184], [0.621, 0.57, 0.383], 0.029);
  board.rod(pearl, [0, 0.015, 0.201], [0.612, 0.581, 0.405], 0.015, true);
  board.plate(
    gold,
    [0, 0, 0.393],
    [
      [0.393, 0.375],
      [0.407, 0.546],
      [0.619, 0.74],
      [0.629, 0.569],
      [0.784, 0.554],
      [0.56, 0.353],
    ],
    0.056,
    0.01,
  );
  board.rod("#fff3bc", [0.405, 0.377, 0.429], [0.684, 0.628, 0.439], 0.016, true);
  rod(pearl, [-0.64, 0.038, -0.16], [-0.64, 1.13, -0.16], 0.019);
  oval(gold, [-0.64, 1.145, -0.16], [0.037, 0.037, 0.037]);
  plate(
    "#ffad51",
    [-0.64, 1.062, -0.16],
    [
      [0, 0.041],
      [-0.207, 0.025],
      [-0.343, -0.05],
      [-0.205, -0.084],
      [0, -0.143],
    ],
    0.029,
    0,
    true,
  );
}

function addClock(parent: THREE.Group, paint: Paint): void {
  const { box, drum, oval } = tools(parent, paint);
  for (const side of [-1, 1]) {
    box("#eda260", [side * 0.4, 0.236, 0], [0.36, 0.47, 0.52]);
    box(ink, [side * 0.4, 0.467, 0], [0.432, 0.075, 0.606]);
    box(vermilion, [side * 0.4, 0.548, 0], [0.41, 0.112, 0.605]).rotation.x = 0.25;
    box(paint.glass, [side * 0.461, 0.249, 0.265], [0.12, 0.202, 0.025], true);
  }
  box("#ffd591", [0, 0.548, 0], [0.667, 1.1, 0.598]);
  box(trim, [0, 0.189, 0.304], [0.243, 0.378, 0.036]);
  box(paint.glass, [0, 0.192, 0.327], [0.149, 0.292, 0.035], true);
  box("#823d5c", [0, 1.129, 0], [0.798, 0.112, 0.723]);
  drum("#f46548", [0, 1.345, 0], 0.094, 0.577, 0.369, 4).rotation.y = Math.PI / 4;
  drum("#ffa945", [0, 1.571, 0], 0.012, 0.035, 0.18, 8);
  oval(gold, [0, 1.65, 0], [0.051, 0.051, 0.051]);
  const face = groupAt(parent, 0, 0.801, 0.491);
  face.rotation.x = -0.171;
  const dial = tools(face, paint);
  for (const [r, d, z, c] of [
    [0.477, 0.144, 0, ink],
    [0.431, 0.065, 0.096, gold],
    [0.374, 0.036, 0.144, "#fff4cf"],
  ] as const) {
    dial.drum(c, [0, 0, z], r, r, d, 40, z > 0.1).rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i * tau) / 12;
    dial.box(
      trim,
      [0.316 * Math.sin(angle), 0.316 * Math.cos(angle), 0.17],
      [i % 3 ? 0.021 : 0.039, i % 3 ? 0.038 : 0.082, 0.02],
    ).rotation.z = -angle;
  }
  dial.rod(ink, [0, 0, 0.19], [0.167, 0.213, 0.19], 0.027);
  dial.rod(ink, [0, 0, 0.19], [-0.165, 0.102, 0.19], 0.031);
  dial.oval(vermilion, [0, 0, 0.211], [0.05, 0.05, 0.027]);
}

function addHouse(parent: THREE.Group, paint: Paint, pencil: boolean): void {
  const { box, drum, plate } = tools(parent, paint);
  box(pearl, [0, 0.325, 0], [1, 0.655, 0.6]);
  plate(
    "#b44753",
    [0, 0.592, 0],
    [
      [-0.63, 0],
      [0, 0.42],
      [0.63, 0],
    ],
    0.74,
    0.029,
  );
  for (const side of [-1, 1]) {
    box(paint.glass, [side * 0.309, 0.33, 0.309], [0.169, 0.232, 0.047], true);
    box("#ff8650", [side * 0.311, 0.828, 0], [0.788, 0.063, 0.818]).rotation.z = -side * 0.59;
  }
  box(ink, [0, 0.215, 0.308], [0.228, 0.444, 0.04]);
  if (pencil) {
    const pen = groupAt(parent, 0.087, 0.76, 0.37);
    pen.rotation.z = -0.66;
    const nib = tools(pen, paint);
    nib.drum(gold, [0, 0, 0], 0.106, 0.106, 0.952, 6);
    nib.drum(pearl, [0, -0.586, 0], 0.108, 0, 0.22, 6);
    nib.drum(ink, [0, -0.672, 0], 0.035, 0, 0.091, 6);
    nib.drum("#e96871", [0, 0.56, 0], 0.104, 0.104, 0.174, 8);
  } else drum(gold, [0, 0.748, 0.4], 0.068, 0.068, 0.03, 12).rotation.x = Math.PI / 2;
}

function coast(seed: number): Point[] {
  const heading = ((seed % 360) * Math.PI) / 180;
  return Array.from({ length: 32 }, (_, i) => {
    const angle = (tau * i) / 32;
    const r =
      0.98 +
      0.054 * Math.sin(3 * angle + heading) +
      0.038 * Math.cos(5 * angle - heading) +
      0.024 * Math.sin(9 * angle + heading);
    return [r * Math.cos(angle), r * 0.842 * Math.sin(angle)];
  });
}

export function makeIsland(
  point: VoyageScenePoint,
  paint: Paint,
  compact: boolean,
  index: number,
): { group: THREE.Group; selection: THREE.Mesh } {
  const group = new THREE.Group();
  group.userData.stageId = point.id;
  const { plate, part, drum, box } = tools(group, paint);
  const seed = Array.from(point.id).reduce(
    (seed, char) => (Math.imul(31, seed) + char.charCodeAt(0)) >>> 0,
    7,
  );
  const outline = coast(seed);
  const terrace = (c: string, y: number, scale: number, height: number, bevel: number): void => {
    const contour: Point[] = outline.map(([x, z]) => [x * scale, z * scale]);
    const layer = plate(c, [0, y, 0], contour, height, bevel);
    layer.rotation.x = -Math.PI / 2;
    const positions = layer.geometry.getAttribute("position");
    const tint = layer.geometry.getAttribute("color");
    const value = new THREE.Color();
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        z = -positions.getY(i);
      const f = THREE.MathUtils.smoothstep(
        positions.getZ(i),
        -height * 0.5 - bevel,
        height * 0.5 + bevel,
      );
      const noise = 0.055 * Math.sin(7 * x + 12 * z) + 0.033 * Math.sin(13 * x - 17 * z);
      value.set(c).multiplyScalar(0.655 + 0.36 * f - 0.15 * x + noise);
      tint.setXYZ(i, value.r, value.g, value.b);
    }
  };
  terrace("#384777", 0.036, 1, 0.182, 0.022);
  terrace("#ad695e", 0.153, 0.973, 0.093, 0.027);
  terrace("#ffcb80", 0.212, 0.948, 0.079, 0.028);
  terrace(
    point.complete ? "#45cda8" : point.current ? "#60ddb1" : "#60b7ac",
    0.279,
    0.895,
    0.072,
    0.038,
  );
  const floor = 0.354;
  const theme = themeFor(point);
  const hall = groupAt(group, 0, floor, -0.082);
  hall.rotation.y = theme === "target" ? -0.246 : index % 3 === 0 ? 0.25 : -0.205;
  if (theme === "book") addLibrary(hall, paint);
  else if (theme === "target" || theme === "headphones")
    addTrainingHall(hall, paint, theme === "headphones");
  else if (theme === "clock") addClock(hall, paint);
  else addHouse(hall, paint, theme === "pencil");
  // Shaded footprints are part of the geometry, with no shadow pass or decal textures.
  const footprint = drum("#3a9988", [0.035, floor + 0.003, -0.018], 0.699, 0.699, 0.004);
  footprint.scale.z = 0.654;
  for (let i = 0; i < 3; i++)
    box(
      i === 0 ? trim : pearl,
      [
        0,
        floor + 0.023 + i * 0.041,
        (theme === "target" || theme === "headphones" ? 0.643 : 0.517) - i * 0.076,
      ],
      [0.477 - 0.042 * i, 0.045, 0.098],
    );
  for (const side of [-1, 1]) {
    const scale = side * (index % 2 ? 1 : -1) > 0 ? 0.626 : 0.426;
    const x = side * 0.724;
    for (let i = 0; i < (compact ? 1 : 2); i++) {
      const h = scale * (i ? 0.53 : 1);
      const z = i ? 0.082 : -0.205;
      const tx = x + (i ? 0.047 * side : 0);
      drum("#246f72", [tx, floor + 0.071, z], 0.038, 0.05, 0.148, 7);
      for (let n = 0; n < 2; n++) {
        const tree = part(
          new THREE.CylinderGeometry(0.008, h * (n ? 0.224 : 0.293), h * 0.64, 7),
          n ? "#138e88" : "#106676",
          [tx, floor + h * (n ? 0.765 : 0.486), z],
          false,
          n ? "#6fe4af" : "#39b694",
        );
        tree.rotation.y = side * 0.4;
      }
    }
    if (!compact) {
      const post = side * 0.329;
      drum(ink, [post, 0.438, 0.475], 0.023, 0.03, 0.2, 8);
      drum("#ffda86", [post, 0.542, 0.475], 0.048, 0.041, 0.094, 8, true);
      drum(trim, [post, 0.61, 0.475], 0, 0.071, 0.055, 8);
      const boulder = part(
        new THREE.DodecahedronGeometry(0.108),
        "#46638e",
        [side * 0.835, 0.091, 0.443],
        false,
        "#aebadb",
      );
      boulder.scale.set(1.25, 0.824, 0.875);
    }
  }
  if (!compact) {
    const pier = groupAt(group, 0.211, 0.254, 0.693);
    pier.rotation.y = 0.26;
    const deck = tools(pier, paint);
    for (let i = 0; i < 4; i++)
      deck.box(i % 2 ? "#cc8155" : "#f4ae6e", [0, 0, i * 0.084], [0.252, 0.044, 0.075]);
    for (const x of [-0.113, 0.113])
      deck.drum("#84525a", [x, -0.136, 0.25], 0.033, 0.035, 0.385, 7);
  }
  batch(group);
  const ring = (color: string, radius: number, weight: number): THREE.Mesh => {
    const path = new THREE.CatmullRomCurve3(
      outline.map(([x, z]) => new THREE.Vector3(x * radius, 0.049, -z * radius)),
      true,
    );
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(path, 64, weight, 5, true),
      new THREE.MeshBasicMaterial({ color }),
    );
    group.add(mesh);
    return mesh;
  };
  if (point.proposed) ring("#ffac5e", 1.076, 0.026);
  const selection = ring("#fff1b6", 1.165, 0.012);
  selection.visible = false;
  return { group, selection };
}

export function makeGuide(paint: Paint): {
  whale: THREE.Group;
  tail: THREE.Group;
  eyes: THREE.Group[];
  flippers: THREE.Group[];
} {
  const whale = new THREE.Group();
  whale.userData.assistant = true;
  const head = groupAt(whale, 0, 0, 0);
  const { part, oval } = tools(head, paint);
  // A single plump body with a contoured, continuous cream muzzle.
  const segments = 48;
  const skin = new THREE.SphereGeometry(1, segments, 32);
  const vertices = skin.getAttribute("position");
  const value = new THREE.Color();
  const azure = new THREE.Color("#167ada"),
    aqua = new THREE.Color("#51edff");
  const cream = new THREE.Color("#fffaf0").multiplyScalar(1.34);
  const chin = new THREE.Color("#b7f2ff").multiplyScalar(1.49);
  const tint = new Float32Array(vertices.count * 3);
  // Two neighbouring latitude rings follow the cheek line to keep the seam smooth at any zoom.
  for (let i = 0; i < vertices.count; i++) {
    const row = Math.floor(i / (segments + 1));
    const a = ((i % (segments + 1)) * tau) / segments;
    const boundary = Math.PI / 2 + 0.445 - 0.529 * Math.sin(a) + 0.347 * Math.cos(a) ** 2;
    const polar =
      row <= 15
        ? ((boundary - 0.009) * row) / 15
        : Math.PI - ((Math.PI - boundary - 0.009) * (32 - row)) / 16;
    const x = -Math.cos(a) * Math.sin(polar),
      y = Math.cos(polar),
      z = Math.sin(a) * Math.sin(polar);
    vertices.setXYZ(i, x * 0.51 * (1 - 0.082 * y), y * 0.407, z * 0.405);
    if (row <= 15) value.copy(azure).lerp(aqua, THREE.MathUtils.smoothstep(y, -0.37, 0.92));
    else value.copy(chin).lerp(cream, THREE.MathUtils.smoothstep(y, -1, -0.412));
    value.toArray(tint, i * 3);
  }
  skin.setAttribute("color", new THREE.BufferAttribute(tint, 3));
  skin.computeVertexNormals();
  head.add(new THREE.Mesh(skin, paint.enamel));
  const eyes: THREE.Group[] = [];
  const flippers: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const eye = groupAt(whale, side * 0.183, 0.043, 0.378);
    const eyeTools = tools(eye, paint);
    eyeTools.oval("#10294c", [0, 0, 0], [0.049, 0.058, 0.036], true);
    eyeTools.oval("#ffffff", [-0.011, 0.019, 0.033], [0.015, 0.016, 0.008], true);
    eyeTools.oval("#a2ecff", [0.014, -0.02, 0.034], [0.007, 0.007, 0.006], true);
    batch(eye);
    eyes.push(eye);
    oval("#ff9e9e", [side * 0.274, -0.031, 0.343], [0.063, 0.025, 0.012], true).rotation.y =
      side * 0.48;
    const fin = groupAt(whale, side * 0.389, -0.125, 0.068);
    const paddle = tools(fin, paint).part(
      new THREE.SphereGeometry(1, 14, 10),
      "#137cc7",
      [side * 0.126, 0, 0.053],
      false,
      "#45dcf5",
    );
    paddle.scale.set(0.195, 0.067, 0.103);
    fin.rotation.z = -side * 0.45;
    flippers.push(fin);
  }
  const smile = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.077, -0.052, 0.405),
    new THREE.Vector3(0, -0.157, 0.407),
    new THREE.Vector3(0.077, -0.052, 0.405),
  );
  part(new THREE.TubeGeometry(smile, 14, 0.014, 7), "#153156", [0, 0, 0], true);
  for (const side of [-1, 1])
    oval("#153156", [0.076 * side, -0.052, 0.405], [0.014, 0.014, 0.014], true);
  // Folded newspaper cap, with a turned-up brim and an enamel star pin.
  const hat = groupAt(head, -0.057, 0.359, -0.008);
  hat.scale.set(1.08, 1.19, 1.06);
  hat.rotation.z = 0.151;
  hat.rotation.y = -0.178;
  const fold = tools(hat, paint);
  fold.plate(
    "#d5ebff",
    [0, 0.008, 0],
    [
      [-0.29, 0],
      [0.297, 0],
      [-0.047, 0.25],
    ],
    0.242,
    0.006,
  );
  fold.plate(
    "#ffffff",
    [0, 0, 0.131],
    [
      [-0.293, 0.015],
      [-0.045, 0.26],
      [-0.029, 0.018],
    ],
    0.012,
    0,
    true,
  );
  fold.plate(
    "#bfe8ff",
    [0, 0, 0.133],
    [
      [-0.02, 0.021],
      [-0.04, 0.26],
      [0.281, 0.018],
    ],
    0.012,
  );
  fold.plate(
    "#fdfbff",
    [0, 0, 0.024],
    [
      [-0.264, -0.032],
      [0.257, -0.032],
      [0.336, 0.086],
      [-0.336, 0.086],
    ],
    0.317,
    0.006,
    true,
  );
  fold.box("#66bef4", [0, -0.009, 0.19], [0.531, 0.023, 0.012], true);
  const star: Point[] = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.031 : 0.065;
    return [Math.sin((i * tau) / 10) * r, Math.cos((i * tau) / 10) * r];
  });
  fold.plate("#ff9c21", [0.101, 0.049, 0.205], star, 0.016, 0.003, true);
  batch(head);
  const tail = groupAt(whale, -0.379, -0.075, -0.195);
  const flukes = tools(tail, paint);
  flukes.oval("#109fcf", [-0.103, 0.071, 0], [0.229, 0.091, 0.086]).rotation.z = -0.521;
  for (const side of [-1, 1]) {
    const tip = flukes.part(
      new THREE.SphereGeometry(1, 14, 10),
      "#12a3d5",
      [side * 0.078 - 0.272, side * 0.018 + 0.221, 0],
      false,
      "#57e3f9",
    );
    tip.rotation.z = side * 0.947 - 0.256;
    tip.scale.set(0.168, 0.069, 0.068);
  }
  batch(tail);
  return { whale, eyes, tail, flippers };
}

// The headlands, beacon and harbour sit outside the pick list, at the far waterline.
export function makeHorizon(
  paint: Paint,
  schoolId: string | undefined,
  night: boolean,
): { cape: THREE.Group; harbour: THREE.Group } {
  const cape = new THREE.Group();
  const { drum, box, part } = tools(cape, paint);
  for (const [x, r] of [
    [0.04, 0.32],
    [0.359, 0.224],
    [-0.268, 0.134],
  ] as const) {
    const rock = part(
      new THREE.DodecahedronGeometry(r),
      "#263967",
      [x, 0.016, 0],
      false,
      "#417488",
    );
    rock.scale.set(1.387, 0.61, 1);
  }
  drum(pearl, [0, 0.456, 0], 0.09, 0.157, 0.614, 12);
  drum(vermilion, [0, 0.462, 0], 0.116, 0.142, 0.177, 12);
  drum(ink, [0, 0.778, 0], 0.158, 0.147, 0.067, 12);
  drum(night ? "#ffe0a0" : paint.glass, [0, 0.891, 0], 0.099, 0.099, 0.177, 10, true);
  drum(vermilion, [0, 1.034, 0], 0.018, 0.158, 0.133, 10);
  for (const x of [-0.092, 0.092]) box(ink, [x, 0.889, 0], [0.014, 0.18, 0.016]);
  batch(cape);

  const harbour = new THREE.Group();
  const campus = tools(harbour, paint);
  if (schoolId) {
    const wide = schoolId === "sspu";
    campus.box("#373e68", [0, 0.045, 0], [2.86, 0.16, 0.819]);
    for (const i of [-1, 0, 1]) {
      const h = i ? 0.43 : wide ? 0.697 : 0.565;
      const x = i * 0.883;
      campus.box("#ddb6a1", [x, h / 2 + 0.112, 0], [0.876, h, 0.536]);
      campus.box(wide ? "#3e92ab" : "#c76155", [x, h + 0.134, 0], [0.916, 0.083, 0.604]);
      for (const dx of [-0.225, 0, 0.225])
        campus.box(paint.glass, [x + dx, h * 0.62 + 0.125, 0.27], [0.112, 0.18, 0.013], true);
    }
  }
  const ship = groupAt(harbour, schoolId ? 1.524 : 0, 0.043, schoolId ? 0.723 : 0);
  const boat = tools(ship, paint);
  boat.plate(
    "#b56245",
    [0, 0, 0],
    [
      [-0.528, 0.177],
      [0.537, 0.177],
      [0.352, 0],
      [-0.288, 0],
    ],
    0.346,
  );
  boat.box(pearl, [0, 0.592, 0], [0.022, 1.01, 0.026]);
  boat.plate(
    "#fff4d9",
    [-0.046, 0.228, 0],
    [
      [-0.445, 0],
      [0, 0.842],
      [0, 0],
    ],
    0.043,
  );
  boat.plate(
    "#ffb466",
    [0.038, 0.231, 0],
    [
      [0, 0],
      [0, 0.632],
      [0.379, 0],
    ],
    0.038,
  );
  batch(harbour);
  return { cape, harbour };
}

export function makeHeadland(layer: number, night: boolean): THREE.Mesh {
  const vertices: number[] = [];
  const tints: number[] = [];
  const from = new THREE.Color(
    night ? ["#8675c2", "#5154a2", "#2c376e"][layer]! : ["#b2b5d8", "#709fbc", "#508099"][layer]!,
  );
  const base = new THREE.Color(night ? "#9994cf" : "#dee3f6");
  // Continuous ridgelines with receding facets. Keep the sky clear around the moon.
  for (let i = 0; i <= 72; i++) {
    const t = i / 72;
    const crest =
      0.54 +
      0.22 * Math.sin(t * 27 + layer * 2.6) +
      0.186 * Math.sin(t * 57.4 + layer * 0.67) +
      0.036 * Math.cos(i * 2.066);
    const gap = THREE.MathUtils.smoothstep(Math.abs(t - 0.644), 0.018, 0.16);
    const edge = Math.abs(t - 0.5) * 2;
    const height =
      crest * (layer === 2 ? edge * edge * 0.287 : 0.127 + edge * 0.098) * gap - 0.02 * layer;
    for (let k = 0; k < 3; k++) {
      vertices.push(
        (t - 0.5) * 1.14 + (k === 1 ? 0.005 : 0),
        k === 0 ? Math.max(0, height) : k === 1 ? Math.max(0, height * 0.47) : -0.032,
        k * 0.013,
      );
      const c = from
        .clone()
        .lerp(base, (k === 2 ? 0.52 : k === 1 ? 0.225 : 0.013) * (1 - layer * 0.39));
      c.multiplyScalar(0.97 + 0.034 * Math.sin(i * 4 + layer)).toArray(tints, tints.length);
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < 72; i++) {
    for (let k = 0; k < 2; k++) {
      const n = i * 3 + k;
      indices.push(n, n + 1, n + 3, n + 3, n + 1, n + 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  g.setIndex(indices);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
}
