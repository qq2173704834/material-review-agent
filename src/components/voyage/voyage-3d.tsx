"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import { voyageDayPhase } from "@/lib/voyage";
import { updateVoyageFrameQuality } from "@/lib/voyage-performance";
import { Check, Flag } from "lucide-react";
import { createPaint, makeIsland, makeGuide, makeHorizon, makeHeadland } from "./voyage-landmarks";
import styles from "./voyage.module.css";

export interface VoyageScenePoint {
  id: string;
  name: string;
  complete: boolean;
  current: boolean;
  selected: boolean;
  proposed: boolean;
  merged?: boolean;
}

export interface Voyage3DProps {
  points: VoyageScenePoint[];
  preview: boolean;
  selectedId?: string;
  progressEvent?: "none" | "celebrate" | "advance";
  progressFromIndex?: number;
  goalId?: string;
  campusSchoolId?: string;
  campusSchoolName?: string;
  assistantOpen?: boolean;
  onSelect: (stageId: string) => void;
  onHover: (stageId: string) => void;
  onFallback: () => void;
}

type Phase = ReturnType<typeof voyageDayPhase>;
const palettes = {
  night: ["#201c62", "#8267cb", "#ffc094", "#20285c", "#225887", "#70ddcf", "#ffddaa"],
  dawn: ["#897bbd", "#f3a4a6", "#ffe1a6", "#385690", "#6cabc8", "#9df6da", "#ffdfac"],
  day: ["#4895e7", "#8edcff", "#fff3d6", "#16599e", "#35a9cb", "#96f6db", "#fffad7"],
  sunset: ["#6552b2", "#e9889a", "#ffbc76", "#342e75", "#7364a2", "#70dbcc", "#ffbd6f"],
};
const elevation = (27 * Math.PI) / 180;
const slope = Math.sin(elevation);
const rise = Math.cos(elevation);

// The orthographic rig is aligned with the coast. One unit along the shore is one CSS pixel.
// Projecting the labels and computing ray hits use the same camera as the water and buildings.
function oceanSurface(
  count: number,
  phase: Phase,
): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.PlaneGeometry(1, 1, 96, 60);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: new THREE.Vector2() },
      uPalette: { value: palettes[phase].map((hex) => new THREE.Color(hex)) },
      uShore: {
        value: Array.from({ length: Math.max(count, 1) }, () => new THREE.Vector3(0, 0, 1)),
      },
      uGuide: { value: new THREE.Vector3() },
      uHorizon: { value: 0.24 },
      uSun: { value: new THREE.Vector3() },
      uBeacon: { value: new THREE.Vector2() },
    },
    defines: { SHORES: Math.max(count, 1), NIGHT: phase === "night" ? 1 : 0 },
    vertexShader: `
      varying vec2 vPosition;
      uniform float uTime;
      uniform vec2 uSize;
      uniform float uHorizon;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vPosition=vec2(world.x,world.z*${slope})+uSize*.5;
        float depth=smoothstep(uHorizon,uHorizon+.15,vPosition.y/uSize.y);
        world.y+=depth*(.47*sin(world.x*.049+world.z*.035+uTime)+.32*cos(world.z*.114-uTime*.68));
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec2 vPosition;
      uniform float uTime,uHorizon;
      uniform vec2 uSize,uBeacon;
      uniform vec3 uPalette[7],uShore[SHORES],uGuide,uSun;
      float hash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      float fall(float x){return 1./(1.+x*x);}
      void main(){
        vec2 uv=vPosition/uSize;
        float depth=(uv.y-uHorizon)/(1.-uHorizon);
        vec3 c;
        if(depth<0.){
          float h=clamp(uv.y/uHorizon,0.,1.);
          c=mix(uPalette[0],uPalette[1],h*h*.92);
          c=mix(c,uPalette[2],smoothstep(.61,1.105,h)*.855);
          float haze=noise(uv*vec2(7.,43.)+vec2(uTime*.013,0.));
          c+=uPalette[2]*smoothstep(.57,.94,haze)*.067*h;
          float d=length(vPosition-uSun.xy)/uSun.z;
          c+=uPalette[6]*(fall(d*1.07)*.95+fall(d*.53)*.089);
          vec2 light=(vPosition-uBeacon)/uSize.y;
          #if NIGHT
            c+=uPalette[6]*(fall(length(light)*46.)*.72+
              smoothstep(0.,.044,-light.x)*(1.-smoothstep(.08,.42,-light.x))*
              fall((light.y-.094*light.x)/(.006+abs(light.x)*.15))*.12);
          #endif
        }else{
          float t=uTime*.46;
          vec2 q=(vPosition-vec2(0.,uHorizon*uSize.y))/clamp(uSize.y/360.,.69,1.5);
          q.y+=1.05*sin(q.x*.041+t)+.53*sin(q.x*.116-q.y*.05-t);
          vec2 flow=vec2(q.x/(17.+depth*15.),q.y/(2.85+depth*3.4));
          float wave=noise(flow+vec2(t,.38*t));
          float chop=noise(flow*vec2(1.93,2.67)-vec2(.51*t,t*.41));
          float swell=noise(q*vec2(.008,.026)+t*.16);
          float light=.62*wave+.38*chop;
          c=mix(uPalette[4],uPalette[3],smoothstep(.02,1.07,depth+.24*(swell-.38)));
          c*=.745+.251*light+.241*swell;
          c=mix(c,uPalette[1],.64*exp(-8.*depth));
          float stripe=(vPosition.x-uSun.x)/uSize.y+.104*(wave-.5);
          float reflection=fall(stripe/(.033+.105*depth));
          c+=uPalette[6]*reflection*(.051+1.12*smoothstep(.548,.922,light))*(1.-depth*.8);
          c+=vec3(.084,.26,.38)*smoothstep(.74,.966,light)*(.2+.8*swell);
          float sparkle=smoothstep(.77,.9,chop)*smoothstep(.53,.81,wave);
          c+=vec3(.48,.71,.87)*sparkle*mix(.36,1.,swell);
          float lantern=fall((vPosition.x-uBeacon.x)/uSize.y*34.);
          c+=uPalette[6]*lantern*exp(-depth*9.)*smoothstep(.415,.835,light)*.52;
          float near=0.,edge=0.,refl=0.,shade=0.;
          for(int i=0;i<SHORES;i++){
            vec3 island=uShore[i];
            vec2 delta=(vPosition-island.xy)/island.z;
            vec2 radial=delta*vec2(1.,2.56);
            float d=length(radial)+.067*(wave-.5)+.081*(swell-.5);
            near=max(near,1.-smoothstep(.95,1.535,d));
            shade=max(shade,1.-smoothstep(.952,1.132,d));
            float ring=1.155+.043*sin(t*1.5+radial.x*5.)+.05*chop;
            edge=max(edge,(1.-smoothstep(.0,.043,abs(d-ring)))*smoothstep(.24,.76,wave));
            refl=max(refl,fall((delta.x+.25*(chop-.5))*3.)*smoothstep(.252,.436,delta.y)*(1.-smoothstep(.43,1.,delta.y)));
          }
          c=mix(c,uPalette[5],near*(.236+.37*wave));
          c=mix(c,uPalette[3],shade*.88);
          c+=vec3(.29,.56,.58)*edge+uPalette[6]*refl*.38*smoothstep(.47,.865,light);
          vec2 wake=(vPosition-uGuide.xy)*vec2(1.,2.8)/max(1.,uGuide.z);
          float r=length(wake);
          c*=.56+.44*smoothstep(.19,.71,r);
          c+=uPalette[5]*(1.-smoothstep(.29,.889,r))*.24;
          c+=vec3(.36,.64,.72)*(1.-smoothstep(.0,.034,abs(r-.637-.046*wave)))*smoothstep(.238,.596,abs(wake.x))*(.37+.6*chop);
          c+=uPalette[5]*(1.-smoothstep(0.,.016,abs(r-.782-.06*wave)))*smoothstep(.596,.788,abs(wake.x))*.51;
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

interface Stop {
  x: number;
  y: number;
  radius: number;
}
interface View {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

function arrange(points: VoyageScenePoint[], view: View): Stop[] {
  const { width: w, height: h, top, bottom } = view;
  const room = Math.max(84, h - top - bottom);
  const n = points.length;
  const narrow = w < 550;
  const columns = n < 6 ? n : Math.ceil(n / 2);
  const stacked = n >= 6;
  const pad = n === 2 ? 0.245 : n === 3 ? (narrow ? 0.155 : 0.195) : n < 6 ? 0.142 : 0.103;
  return points.map((point, i) => {
    const row = Math.floor(i / columns);
    const col = row ? columns - 1 - (i % columns) : i;
    let left = n === 1 ? 0.535 : pad + (col * (1 - 2 * pad)) / (columns - 1);
    if (n === 3 && i === 1) left = 0.522;
    if (n === 2 && i === 1) left = 0.699;
    const active = point.current;
    let y = stacked ? (row ? 0.743 : 0.375) : i % 2 ? 0.678 : 0.569;
    if (n === 3) {
      y = i === 0 ? (narrow ? 0.531 : 0.616) : i === 1 ? 0.694 : 0.589;
      if (narrow && !points[1]?.current) y = active ? 0.656 : 0.511;
    }
    if (n === 2) y = i ? 0.676 : 0.558;
    if (n === 1) y = 0.658;
    const radius =
      n === 1
        ? Math.min(w * 0.201, room * 0.292)
        : n === 2
          ? Math.min(w * 0.143, room * 0.252)
          : n === 3
            ? Math.min(w * (narrow ? 0.119 : 0.088), room * 0.239)
            : Math.min(w * (0.341 / columns), room * (stacked ? 0.105 : 0.195));
    const r = radius * (active && n > 1 ? (n === 3 ? 1.189 : 1.087) : 1);
    // Leave the top of the clock and the label clear of the parent's toolbar and task links.
    const cap = h - bottom - r * 0.462 - (w < 550 && !active ? 6 : 48);
    const anchor = Math.min(cap, Math.max(top + r * 1.82 + 7, top + room * y));
    return { x: w * left, y: anchor, radius: r };
  });
}

function journey(
  points: VoyageScenePoint[],
  stops: Stop[],
  view: View,
  preview: boolean,
): THREE.Mesh {
  // A thin continuous purple keel with a luminous completed leg and dashed future legs.
  const vertices: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  let offset = 0;
  const { width, height } = view;
  const world = (stop: Stop): THREE.Vector3 =>
    new THREE.Vector3(stop.x - width / 2, 1.29, (stop.y - height / 2) / slope);
  const thickness = width < 550 ? 1.28 : 2.07;
  for (let i = 1; i < stops.length; i++) {
    const a = world(stops[i - 1]!),
      b = world(stops[i]!);
    const bend = (i % 2 ? -1 : 1) * Math.min(34, Math.abs(b.x - a.x) * 0.14);
    const mid = a.clone().lerp(b, 0.5);
    if (Math.abs(b.x - a.x) < 2) mid.x += Math.min(width * 0.083, 80);
    else mid.z += (bend * 2) / slope;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const done = points[i - 1]!.complete;
    const core = new THREE.Color(preview ? "#ffd18e" : done ? "#9ffff2" : "#ede4ff");
    const aura = new THREE.Color(done && !preview ? "#34c4d6" : "#6d4fd8");
    const count = Math.ceil(a.distanceTo(b) / 4);
    const side = new THREE.Vector3();
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      const p = curve.getPoint(t);
      const d = curve.getTangent(t);
      side.set(-d.z * slope, 0, d.x).normalize();
      const lit = (!preview && done) || j % 5 < 3;
      for (const k of [-3.5, -1.32, -0.68, 0.68, 1.32, 3.5]) {
        const line = Math.abs(k) < 1 && lit;
        vertices.push(p.x + side.x * thickness * k, p.y, p.z + (side.z * thickness * k) / slope);
        const c = line ? core : aura;
        colors.push(c.r, c.g, c.b, line ? 1 : Math.abs(k) > 3 ? 0 : done ? 0.6 : 0.84);
      }
      if (j > 0)
        for (let k = 0; k < 5; k++) {
          const v = offset - 6 + k;
          indices.push(v, v + 1, v + 6, v + 6, v + 1, v + 7);
        }
      offset += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      vertexColors: true,
      depthWrite: false,
      forceSinglePass: true,
    }),
  );
}

// Reuse the existing layout's actual occupied height, including wrapping links.
function measure(container: HTMLDivElement): View {
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);
  const map = container.closest(`.${styles.map}`);
  const toolbar = map?.closest(`.${styles.home}`)?.querySelector(`.${styles.heading}`);
  const rect = container.getBoundingClientRect();
  const head = toolbar?.getBoundingClientRect();
  const foot = map?.querySelector(`.${styles.mapCopy}`)?.getBoundingClientRect();
  const top =
    head && head.bottom > rect.top && head.top < rect.bottom ? head.bottom - rect.top + 6 : 0;
  const bottom = foot?.height ? rect.bottom - foot.top + 6 : 0;
  return { width, height, top, bottom };
}

function disposeObject(object: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    for (const material of Array.isArray(child.material) ? child.material : [child.material])
      materials.add(material);
  });
  materials.forEach((material) => material.dispose());
}

export function Voyage3D({
  points,
  preview,
  selectedId,
  progressEvent = "none",
  progressFromIndex,
  goalId,
  campusSchoolId,
  campusSchoolName,
  assistantOpen,
  onSelect,
  onHover,
  onFallback,
}: Voyage3DProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    setSelected: (id?: string) => void;
    handoff: (open: boolean) => void;
    playProgress: (kind: "none" | "celebrate" | "advance", fromIndex?: number) => void;
  } | null>(null);
  const callbacks = useRef({ onSelect, onHover, onFallback });
  const [phase, setPhase] = useState(() => voyageDayPhase(new Date().getHours()));
  useEffect(() => {
    callbacks.current = { onSelect, onHover, onFallback };
  }, [onSelect, onHover, onFallback]);
  useEffect(() => {
    const update = (): void => setPhase(voyageDayPhase(new Date().getHours()));
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  // Selection can refer to a child of the merged stage. Keep the same canvas on selection.
  const selected =
    points.find((p) => p.id === selectedId)?.id ?? points.find((p) => p.selected)?.id;
  const stageGeometry = points.map(({ id, name, complete, current, proposed, merged }) => ({
    id,
    name,
    complete,
    current,
    proposed,
    merged,
  }));
  const signature = JSON.stringify([
    stageGeometry,
    phase,
    goalId,
    campusSchoolId,
    campusSchoolName,
    preview,
  ]);

  useEffect(() => {
    const container = host.current;
    if (!container || !window.WebGLRenderingContext || !points.length) {
      callbacks.current.onFallback();
      return;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: false,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      callbacks.current.onFallback();
      return;
    }
    const canvas = renderer.domElement;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1 : 1.5),
    );
    container.appendChild(canvas);
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      "备考航线三维场景；悬停查看阶段，点击选择，按 Escape 回到全景",
    );
    const labels = Array.from(container.querySelectorAll<HTMLElement>("[data-shore]"));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
    camera.position.set(0, 3500 * slope, 3500 * rise);
    camera.lookAt(0, 0, 0);
    const night = phase === "night";
    const ambient = new THREE.HemisphereLight(
      night ? "#e4efff" : "#fffbe7",
      night ? "#969de0" : "#9bbceb",
      night ? 2.064 : 2.24,
    );
    const key = new THREE.DirectionalLight(
      phase === "day" ? "#fff8dd" : night ? "#ffefde" : "#ffd6ac",
      night ? 2.06 : 2.23,
    );
    key.position.set(-6, 9, 6);
    const paint = createPaint(night);
    const ocean = oceanSurface(points.length, phase);
    const water = ocean.material.uniforms;
    const hills = [0, 1, 2].map((layer) => makeHeadland(layer, night));
    const { cape, harbour } = makeHorizon(paint, campusSchoolId, night);
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(1, 44, 24),
      new THREE.MeshBasicMaterial({ color: night ? "#fff3ce" : "#fff9df" }),
    );
    scene.add(ambient, key, ocean, sun, cape, harbour, ...hills);

    const pickTargets: THREE.Object3D[] = [];
    const islands = points.map((point, i) => {
      const island = makeIsland(point, paint, points.length >= 6, i);
      pickTargets.push(
        ...island.group.children.filter(
          (child) =>
            child instanceof THREE.Mesh &&
            (child.material === paint.enamel || child.material === paint.luminous),
        ),
      );
      scene.add(island.group);
      return island;
    });
    const { whale, tail, flippers, eyes } = makeGuide(paint);
    whale.traverse((part) => {
      if (part instanceof THREE.Mesh) pickTargets.push(part);
    });
    scene.add(whale);
    const guideIndex = points.findIndex((point) => point.current);
    const home = guideIndex < 0 ? points.length - 1 : guideIndex;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motion.matches;
    let lastTime = 0,
      frame = 0;
    let quality = { lowSince: null as number | null, degraded: false };
    let visible = !document.hidden,
      inView = true,
      stopped = false;
    let hovered = "",
      chosen: string | undefined;
    let view = measure(container);
    let stops: Stop[] = [];
    let route: THREE.Mesh | undefined;
    let pins: THREE.Vector3[] = [];
    let bodyWidth = 1;
    let facing = 1;
    const parallax = new THREE.Vector2(),
      pointerShift = new THREE.Vector2();
    let selectionStarted = 0;
    const focus = new THREE.Vector3(0, 0, 1),
      fromFocus = focus.clone(),
      toFocus = focus.clone();
    const base = new THREE.Vector3();
    const labelPoint = new THREE.Vector3();
    const project = (x: number, y: number, z = 0): THREE.Vector3 =>
      new THREE.Vector3(x - view.width * 0.5, z, (y - view.height * 0.5 + z * rise) / slope);
    const positionLabels = (): void => {
      for (const [i, label] of labels.entries()) {
        if (label.hidden) continue;
        const stop = stops[i]!;
        labelPoint.copy(islands[i]!.group.position);
        labelPoint.z += stop.radius * 1.014;
        labelPoint.project(camera);
        const x = THREE.MathUtils.clamp(
          (labelPoint.x + 1) * view.width * 0.5,
          baseMargins[i]!,
          view.width - baseMargins[i]!,
        );
        const y = Math.min(
          (1 - labelPoint.y) * view.height * 0.5 + 8,
          view.height - view.bottom - 37,
        );
        const transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translateX(-50%)`;
        if (label.style.transform !== transform) label.style.transform = transform;
      }
    };
    const baseMargins: number[] = [];
    const layout = (): void => {
      view = measure(container);
      const { width: w, height: h, top, bottom } = view;
      renderer.setSize(w, h, false);
      camera.left = -w / 2;
      camera.right = w / 2;
      camera.top = h / 2;
      camera.bottom = -h / 2;
      camera.updateProjectionMatrix();
      const horizon = h * (top ? 0.235 : 0.251);
      ocean.scale.set(w * 1.17, 1, (h * 1.19) / slope);
      water.uSize!.value.set(w, h);
      water.uHorizon!.value = horizon / h;
      const solarX = w * (top ? 0.328 : 0.666),
        solarY = horizon * 0.455;
      const solarRadius = Math.min(h * 0.061, w * 0.046);
      sun.position.copy(project(solarX, solarY, 9 + solarRadius));
      sun.scale.setScalar(solarRadius);
      water.uSun!.value.set(solarX, solarY, solarRadius);
      hills.forEach((hill, i) => {
        hill.scale.set(w, h * 0.715, h);
        hill.position.copy(project(w * 0.5, horizon - 1 + i * 1.5));
      });
      const capeScale = Math.min(w * 0.066, h * 0.165);
      cape.scale.setScalar(capeScale);
      cape.position.copy(project(w * 0.94, horizon + h * 0.056));
      water.uBeacon!.value.set(w * 0.94, horizon + h * 0.056 - 0.891 * capeScale * rise);
      const dockSize = Math.min(w * (campusSchoolId ? 0.031 : 0.036), h * 0.099);
      harbour.position.copy(project(w * (top ? 0.098 : 0.069), horizon + h * 0.067));
      harbour.scale.setScalar(dockSize);
      const room = Math.max(84, h - top - bottom);
      stops = arrange(points, view);
      if (route) {
        scene.remove(route);
        disposeObject(route);
      }
      if (stops.length > 1) {
        route = journey(points, stops, view, preview);
        scene.add(route);
      }
      const columns = points.length < 6 ? points.length : Math.ceil(points.length / 2);
      const gap = columns <= 1 ? w : Math.abs(stops[0]!.x - stops[1]!.x);
      const tight = w < 550 || gap < 106 || (points.length >= 6 && room < 307);
      stops.forEach(({ x, y, radius }, i) => {
        const island = islands[i]!.group;
        island.position.copy(project(x, y));
        island.scale.setScalar(radius);
        water.uShore!.value[i].set(x, y, radius);
        const label = labels[i]!;
        label.hidden = tight && (guideIndex < 0 ? i !== home : i !== guideIndex);
        const maxWidth = Math.max(
          1,
          Math.min(w - 22, tight ? Math.min(185, w * 0.493) : Math.min(214, gap * 0.81)),
        );
        label.style.maxWidth = maxWidth + "px";
      });
      // Only measure text after changing the layout. Leave the guide its own space
      // between the two nearest labels, including the flukes and the open-panel pose.
      for (const [i, label] of labels.entries())
        baseMargins[i] = label.hidden ? 0 : Math.min(label.offsetWidth / 2 + 10, w / 2);
      const single = points.length === 1;
      const small = w < 550;
      const dense = points.length > 3;
      bodyWidth = Math.min(
        w * (single ? 0.173 : dense ? 0.079 : small ? 0.151 : 0.104),
        room * (dense ? 0.202 : 0.276),
        gap * (dense ? 0.46 : 0.624),
      );
      const anchor = stops[home]!;
      facing = anchor.x < w * 0.31 ? -1 : 1;
      const channels = stops.map((stop) => {
        const direction = stop.x < w * 0.31 ? -1 : 1;
        const middle = stop.x - direction * (single ? w * 0.25 : gap * 0.5);
        let left = 4,
          right = w - 4;
        for (const [i, other] of stops.entries()) {
          const margin = baseMargins[i]!;
          if (!margin || (stops.length >= 6 && i < columns)) continue;
          const x = THREE.MathUtils.clamp(other.x, margin, w - margin);
          if (other.x < middle) left = Math.max(left, x + margin);
          else right = Math.min(right, x - margin);
        }
        return { direction, left, right };
      });
      const channel = channels[home]!;
      bodyWidth = Math.min(bodyWidth, Math.max(w * 0.041, (channel.right - channel.left) / 1.86));
      pins = stops.map((stop, i) => {
        const { direction, left, right } = channels[i]!;
        const offset = dense ? gap * 0.49 : stop.radius + bodyWidth * (single ? 0.76 : 0.647);
        const x = THREE.MathUtils.clamp(
          stop.x - direction * offset,
          left + bodyWidth * (direction === 1 ? 1.02 : 0.84),
          right - bodyWidth * (direction === 1 ? 0.84 : 1.02),
        );
        const targetY = dense
          ? top + room * 0.892
          : small
            ? Math.max(stop.y + 0.132 * room, top + room * 0.796)
            : Math.max(top + room * 0.773, stop.y + bodyWidth * 0.264);
        const y = Math.min(targetY, h - bottom - bodyWidth * 0.792 - 4);
        return project(x, y, bodyWidth * 0.362);
      });
      base.copy(pins[home]!);
      fromFocus.set(0, 0, 1);
      focus.copy(fromFocus);
      toFocus.copy(focus);
      pointerShift.set(0, 0);
      parallax.set(0, 0);
    };
    layout();

    let handoffStart = 0,
      handoffFrom = 0,
      handoffAmount = 0;
    let open = false;
    let swimStart = 0,
      swimFrom = -1,
      celebrateStart = 0;
    const ease = (value: number): number => {
      const t = THREE.MathUtils.clamp(value, 0, 1);
      return t * t * (3 - 2 * t);
    };
    const render = (time: number, dt: number): void => {
      const cameraEase = reduced ? 1 : ease((time - selectionStarted) / 320);
      focus.copy(fromFocus).lerp(toFocus, cameraEase);
      parallax.lerp(pointerShift, reduced ? 1 : 1 - Math.exp(-dt / 110));
      camera.position.set(
        focus.x + parallax.x,
        3500 * slope,
        3500 * rise + (focus.y + parallax.y) / slope,
      );
      camera.zoom = focus.z;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const idle = reduced ? 0 : time * 0.001;
      water.uTime!.value = idle;
      const elapsed = handoffStart ? time - handoffStart : Infinity;
      const handoffEase = reduced ? 1 : ease(elapsed / (open ? 620 : 400));
      handoffAmount = THREE.MathUtils.lerp(handoffFrom, open ? 1 : 0, handoffEase);
      const arrival = handoffEase === 1 ? 0 : Math.sin(handoffEase * Math.PI);
      const advancing = swimFrom >= 0 && !reduced;
      const progress = advancing ? ease((time - swimStart) / 740) : 1;
      const splash = progress < 1 ? Math.sin(progress * Math.PI) : 0;
      const cheer =
        !reduced && celebrateStart && time >= celebrateStart && time - celebrateStart < 440
          ? Math.sin((Math.PI * (time - celebrateStart)) / 440)
          : 0;
      if (advancing) whale.position.copy(pins[swimFrom]!).lerp(base, progress);
      else whale.position.copy(base);
      if (progress === 1) swimFrom = -1;
      const size = bodyWidth * (1 + 0.093 * handoffAmount);
      whale.scale.set(size * facing, size, size);
      whale.position.x += bodyWidth * facing * handoffAmount * 0.066;
      whale.position.z += bodyWidth * (0.222 * handoffAmount + 0.083 * splash);
      whale.position.y +=
        bodyWidth *
        (0.086 * arrival + 0.261 * splash + 0.074 * cheer + 0.016 * Math.sin(idle * 1.624));
      whale.rotation.order = "XYZ";
      whale.rotation.x = -elevation + 0.056 - 0.043 * handoffAmount;
      whale.rotation.y = facing * (0.24 * (1 - handoffAmount) + 0.017 * Math.sin(idle * 0.93));
      whale.rotation.z =
        facing *
        (0.037 * Math.sin(idle * 1.625) - 0.093 * arrival - 0.103 * cheer + 0.136 * splash);
      tail.rotation.z =
        0.102 * Math.sin(idle * 2.241) +
        (0.34 * cheer + 0.27 * splash + 0.21 * arrival) * Math.sin(idle * 18);
      for (const [i, fin] of flippers.entries())
        fin.rotation.z = (i ? 1 : -1) * (-0.48 + 0.13 * Math.sin(idle * 2.16 + i) + 0.32 * cheer);
      const blink = 1 - 0.94 * Math.max(0, 1 - Math.abs((idle % 5.829) - 5.5) / 0.109);
      for (const eye of eyes) eye.scale.y = blink;
      water.uGuide!.value.set(
        whale.position.x + view.width * 0.5,
        whale.position.z * slope + view.height * 0.5,
        size,
      );
      for (const [i, { group }] of islands.entries()) {
        const highlighted = points[i]!.id === hovered || points[i]!.id === chosen;
        group.position.y = THREE.MathUtils.lerp(
          group.position.y,
          highlighted ? Math.min(4, stops[i]!.radius * 0.047) : 0,
          reduced ? 1 : 1 - Math.exp(-dt / 55),
        );
      }
      positionLabels();
      renderer.render(scene, camera);
    };
    const requestStatic = (): void => {
      if (reduced && visible && inView) render(performance.now(), 0);
    };
    const setSelected = (id?: string): void => {
      chosen = id;
      for (const [i, { selection }] of islands.entries()) selection.visible = points[i]!.id === id;
      const stop = stops[points.findIndex((point) => point.id === id)];
      fromFocus.copy(focus);
      if (stop && view.width >= 600 && points.length < 6) {
        toFocus.set(
          (stop.x - view.width * 0.5) * 0.045,
          (stop.y - view.height * 0.5) * 0.04,
          1.037,
        );
      } else toFocus.set(0, 0, 1);
      selectionStarted = performance.now();
      requestStatic();
    };
    const handoff = (next: boolean): void => {
      if (next === open) return;
      open = next;
      swimFrom = -1;
      celebrateStart = 0;
      handoffFrom = handoffAmount;
      handoffStart = performance.now();
      requestStatic();
    };
    const playProgress = (kind: "none" | "celebrate" | "advance", from?: number): void => {
      if (
        kind === "none" ||
        open ||
        reduced ||
        (handoffStart > 0 && performance.now() - handoffStart < 400)
      )
        return;
      if (kind === "advance" && from !== undefined && pins[from]) {
        swimFrom = from;
        swimStart = performance.now();
        celebrateStart = 0;
      } else if (swimFrom < 0) celebrateStart = performance.now();
    };
    api.current = { setSelected, handoff, playProgress };
    chosen = selected;
    for (const [i, { selection }] of islands.entries())
      selection.visible = points[i]!.id === chosen;
    open = !!assistantOpen;
    handoffAmount = handoffFrom = Number(open);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const resolveHit = (event: MouseEvent): THREE.Object3D | undefined => {
      const bounds = canvas.getBoundingClientRect();
      pointer.set(
        ((event.clientX - bounds.left) * 2) / bounds.width - 1,
        1 - ((event.clientY - bounds.top) * 2) / bounds.height,
      );
      raycaster.setFromCamera(pointer, camera);
      let hit = raycaster.intersectObjects(pickTargets, false)[0]?.object;
      while (hit?.parent && hit.parent !== scene) hit = hit.parent;
      return hit;
    };
    let pointerDown: { x: number; y: number } | undefined;
    const pointDown = (event: PointerEvent): void => {
      pointerDown = { x: event.clientX, y: event.clientY };
    };
    const click = (event: MouseEvent): void => {
      const origin = pointerDown;
      pointerDown = undefined;
      if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8) return;
      const hit = resolveHit(event);
      if (typeof hit?.userData.stageId === "string")
        callbacks.current.onSelect(hit.userData.stageId);
      else if (hit?.userData.assistant && goalId)
        window.dispatchEvent(new CustomEvent("study-assistant:open", { detail: goalId }));
    };
    const over = (next: string): void => {
      if (next === hovered) return;
      hovered = next;
      callbacks.current.onHover(next);
      requestStatic();
    };
    const move = (event: PointerEvent): void => {
      const hit = resolveHit(event);
      const next = hit?.userData.stageId;
      canvas.style.cursor = next || (hit?.userData.assistant && goalId) ? "pointer" : "default";
      over(typeof next === "string" ? next : "");
      if (!reduced && event.pointerType === "mouse" && view.width >= 768)
        pointerShift.set(pointer.x * 4, -pointer.y * 2);
    };
    const leave = (): void => {
      pointerShift.set(0, 0);
      over("");
    };
    const keyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      fromFocus.copy(focus);
      toFocus.set(0, 0, 1);
      selectionStarted = performance.now();
      pointerShift.set(0, 0);
      requestStatic();
    };
    const lost = (event: Event): void => {
      event.preventDefault();
      callbacks.current.onFallback();
    };
    canvas.addEventListener("click", click);
    canvas.addEventListener("pointerdown", pointDown);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("keydown", keyDown);
    canvas.addEventListener("webglcontextlost", lost);

    const animate = (time: number): void => {
      if (stopped || !visible || !inView || reduced) return;
      frame = window.requestAnimationFrame(animate);
      const dt = lastTime ? time - lastTime : 16;
      if (lastTime && dt < 30) return;
      if (lastTime) {
        const next = updateVoyageFrameQuality(quality, time, 1000 / dt);
        quality = next.state;
        if (next.action === "reduce-resolution") renderer.setPixelRatio(1);
        if (next.action === "fallback") callbacks.current.onFallback();
      }
      lastTime = time;
      render(time, dt);
    };
    const schedule = (): void => {
      window.cancelAnimationFrame(frame);
      lastTime = 0;
      const active = visible && inView && !stopped;
      container.dataset.animationState = active ? (reduced ? "static" : "running") : "paused";
      if (!active) return;
      if (reduced) requestStatic();
      else frame = window.requestAnimationFrame(animate);
    };
    const onVisibility = (): void => {
      visible = !document.hidden;
      schedule();
    };
    const onMotion = (): void => {
      reduced = motion.matches;
      if (reduced) {
        pointerShift.set(0, 0);
        swimFrom = -1;
        celebrateStart = 0;
        handoffStart = 0;
        fromFocus.copy(toFocus);
      }
      schedule();
    };
    document.addEventListener("visibilitychange", onVisibility);
    motion.addEventListener("change", onMotion);
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? false;
      schedule();
    });
    intersection.observe(container);
    const resize = new ResizeObserver(() => {
      const next = measure(container);
      if (
        next.width === view.width &&
        next.height === view.height &&
        next.top === view.top &&
        next.bottom === view.bottom
      )
        return;
      layout();
      render(performance.now(), 16);
    });
    resize.observe(container);
    const toolbar = container.closest(`.${styles.home}`)?.querySelector(`.${styles.heading}`);
    if (toolbar) resize.observe(toolbar);
    const overlay = container.closest(`.${styles.map}`)?.querySelector(`.${styles.mapCopy}`);
    if (overlay) resize.observe(overlay);
    if (!reduced && view.width >= 768) {
      fromFocus.z = 0.967;
      selectionStarted = performance.now();
    }
    render(performance.now(), 16);
    schedule();
    canvas.dataset.rendered = "true";
    return () => {
      stopped = true;
      container.dataset.animationState = "disposed";
      window.cancelAnimationFrame(frame);
      api.current = null;
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
      canvas.removeEventListener("click", click);
      canvas.removeEventListener("pointerdown", pointDown);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("keydown", keyDown);
      canvas.removeEventListener("webglcontextlost", lost);
      disposeObject(scene);
      renderer.dispose();
      canvas.remove();
    };
    // Scene inputs are serialized above. Selection and assistant changes use the live rig below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  useEffect(() => {
    api.current?.setSelected(selected);
  }, [selected]);
  useEffect(() => {
    api.current?.handoff(!!assistantOpen);
  }, [assistantOpen]);
  useEffect(() => {
    api.current?.playProgress(progressEvent, progressFromIndex);
  }, [progressEvent, progressFromIndex, signature]);

  return (
    <div
      ref={host}
      className={styles.archipelago}
      data-testid="voyage-3d-canvas"
      data-phase={phase}
    >
      <div aria-hidden="true" className={styles.shoreLabels}>
        {points.map((point) => (
          <span
            key={point.id}
            data-shore={point.id}
            data-current={point.current}
            data-selected={point.id === selected}
            className={styles.shoreLabel}
          >
            {point.current && (
              <>
                <Flag size={15} fill="currentColor" strokeWidth={2.4} />
                当前 ·{" "}
              </>
            )}
            <span>{point.name}</span>
            {point.complete && <Check size={16} strokeWidth={3} />}
          </span>
        ))}
      </div>
    </div>
  );
}
