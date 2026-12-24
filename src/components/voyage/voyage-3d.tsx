"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import { voyageDayPhase } from "@/lib/voyage";
import { updateVoyageFrameQuality } from "@/lib/voyage-performance";

export interface VoyageScenePoint {
  id: string;
  name: string;
  complete: boolean;
  current: boolean;
  selected: boolean;
  proposed: boolean;
}

export interface Voyage3DProps {
  points: VoyageScenePoint[];
  preview: boolean;
  selectedId?: string;
  goalId?: string;
  campusSchoolId?: string;
  campusSchoolName?: string;
  assistantOpen?: boolean;
  onSelect: (stageId: string) => void;
  onHover: (stageId: string) => void;
  onFallback: () => void;
}

export function Voyage3D({
  points,
  preview,
  selectedId,
  goalId,
  campusSchoolId,
  campusSchoolName,
  assistantOpen,
  onSelect,
  onHover,
  onFallback,
}: Voyage3DProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const whaleRef = useRef<THREE.Group | null>(null);
  const select = useRef(onSelect);
  const hover = useRef(onHover);
  const fallback = useRef(onFallback);
  const [phase, setPhase] = useState(() => voyageDayPhase(new Date().getHours()));
  useEffect(() => {
    select.current = onSelect;
    hover.current = onHover;
    fallback.current = onFallback;
  }, [onSelect, onHover, onFallback]);
  useEffect(() => {
    const updatePhase = (): void => setPhase(voyageDayPhase(new Date().getHours()));
    const timer = window.setInterval(updatePhase, 60_000);
    document.addEventListener("visibilitychange", updatePhase);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updatePhase);
    };
  }, []);
  const pointData = points.map(({ id, name, complete, current, proposed }) => ({
    id,
    name,
    complete,
    current,
    proposed,
  }));
  const signature = JSON.stringify([
    pointData,
    preview,
    selectedId,
    goalId,
    campusSchoolId,
    campusSchoolName,
    phase,
  ]);

  useEffect(() => {
    const container = host.current;
    if (!container || !window.WebGLRenderingContext) {
      fallback.current();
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
      fallback.current();
      return;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const scene = new THREE.Scene();
    const palettes = {
      dawn: { sky: "#efc1a9", fog: "#f5ded0", water: "#86c9c7", ambient: "#f5e6dd" },
      day: { sky: "#8fd6df", fog: "#bcefeb", water: "#69c8d7", ambient: "#f5ffff" },
      sunset: { sky: "#db9a92", fog: "#eed0b8", water: "#559fae", ambient: "#f3d9c6" },
      night: { sky: "#183251", fog: "#2c506c", water: "#286883", ambient: "#abc4e5" },
    };
    const palette = palettes[phase];
    scene.background = new THREE.Color(palette.sky);
    scene.fog = new THREE.Fog(palette.fog, 18, 34);
    const frustumWidth = pointData.length > 1 ? 22 : 16;
    const frustumHeight = (frustumWidth * height) / width;
    const camera = new THREE.OrthographicCamera(
      -frustumWidth / 2,
      frustumWidth / 2,
      frustumHeight / 2,
      -frustumHeight / 2,
      0.1,
      80,
    );
    camera.position.set(8, 12, 15);
    camera.lookAt(0, 0, 0);
    const overviewPosition = camera.position.clone();
    const overviewTarget = new THREE.Vector3(0, 0, 0);
    const focusTarget = new THREE.Vector3(0, 0, 0);
    const focusPosition = overviewPosition.clone();
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1 : 1.5),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const hemisphere = new THREE.HemisphereLight(
      palette.ambient,
      "#6e9ca4",
      phase === "night" ? 1.15 : 2.1,
    );
    scene.add(hemisphere);
    const sunlight = new THREE.DirectionalLight(
      phase === "night" ? "#a9c9ed" : "#fff5d6",
      phase === "night" ? 1.15 : 3.3,
    );
    sunlight.position.set(-7, 12, 6);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(1024, 1024);
    scene.add(sunlight);

    const oceanGeometry = new THREE.PlaneGeometry(28, 18, 64, 40);
    oceanGeometry.rotateX(-Math.PI / 2);
    const oceanPosition = oceanGeometry.getAttribute("position");
    const oceanBase = Float32Array.from(oceanPosition.array);
    const ocean = new THREE.Mesh(
      oceanGeometry,
      new THREE.MeshStandardMaterial({
        color: palette.water,
        roughness: 0.3,
        metalness: 0.04,
        flatShading: false,
      }),
    );
    ocean.position.y = -0.12;
    ocean.receiveShadow = true;
    scene.add(ocean);

    const markers = new Map<string, THREE.Group>();
    const pickTargets: THREE.Object3D[] = [];
    const total = Math.max(1, pointData.length);
    const positions = pointData.map((point, index) => {
      if (total === 1) return { x: 0, z: 0 };
      if (total <= 5)
        return {
          x: -4.3 + (index * 8.6) / (total - 1),
          z: index % 2 === 0 ? -0.95 : 0.95,
        };
      const row = Math.floor(index / 6);
      const column = index % 6;
      return {
        x: (row % 2 === 0 ? -1 : 1) * (4.2 - column * 1.68),
        z: row === 0 ? -1.85 : 1.85,
      };
    });
    const islandMaterial = new THREE.MeshStandardMaterial({ color: "#27957b", roughness: 0.84 });
    const sandMaterial = new THREE.MeshStandardMaterial({ color: "#f8dea7", roughness: 1 });
    const treeMaterial = new THREE.MeshStandardMaterial({ color: "#4fb482", roughness: 0.86 });
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#926a45", roughness: 1 });
    const neutralIslandMaterial = new THREE.MeshStandardMaterial({
      color: "#8fcab8",
      roughness: 0.9,
    });

    const addTree = (parent: THREE.Group, x: number, z: number, scale: number): void => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.42, 7), trunkMaterial);
      trunk.position.set(x, 0.39 * scale, z);
      trunk.scale.setScalar(scale);
      trunk.castShadow = true;
      parent.add(trunk);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), treeMaterial);
      crown.position.set(x, 0.68 * scale, z);
      crown.scale.set(scale * 1.3, scale, scale * 1.2);
      crown.castShadow = true;
      parent.add(crown);
    };

    pointData.forEach((point, index) => {
      const position = positions[index]!;
      const island = new THREE.Group();
      island.position.set(position.x, 0, position.z);
      island.userData.stageId = point.id;
      const radius = total === 1 ? 1.65 : total <= 5 ? 1.1 : 0.78;
      const lower = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.14, 0.34, 12),
        point.complete ? islandMaterial : neutralIslandMaterial,
      );
      lower.position.y = 0.14;
      lower.castShadow = true;
      lower.receiveShadow = true;
      island.add(lower);
      const shore = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.96, radius * 1.09, 0.12, 12),
        sandMaterial,
      );
      shore.position.y = 0.35;
      shore.castShadow = true;
      island.add(shore);
      const grass = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.79, radius * 0.9, 0.18, 12),
        point.current ? islandMaterial : treeMaterial,
      );
      grass.position.y = 0.49;
      grass.castShadow = true;
      island.add(grass);
      addTree(island, -radius * 0.28, -radius * 0.12, total > 5 ? 0.65 : 0.9);
      addTree(island, radius * 0.33, radius * 0.18, total > 5 ? 0.58 : 0.78);
      if (total <= 5) addTree(island, 0, radius * 0.45, 0.65);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 0.34, radius * 0.26, radius * 0.3),
        new THREE.MeshStandardMaterial({ color: "#e8b56f", roughness: 0.9 }),
      );
      cabin.position.set(-radius * 0.48, 0.65, radius * 0.4);
      cabin.castShadow = true;
      island.add(cabin);
      const cabinRoof = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 0.3, radius * 0.22, 4),
        new THREE.MeshStandardMaterial({ color: "#b77954", roughness: 0.88 }),
      );
      cabinRoof.rotation.y = Math.PI / 4;
      cabinRoof.position.set(-radius * 0.48, 0.83, radius * 0.4);
      cabinRoof.castShadow = true;
      island.add(cabinRoof);
      if (phase === "night") {
        const window = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 8, 6),
          new THREE.MeshBasicMaterial({ color: "#ffe69a" }),
        );
        window.position.set(-radius * 0.48 + radius * 0.18, 0.66, radius * 0.4 + radius * 0.16);
        island.add(window);
      }
      const flagPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6),
        new THREE.MeshStandardMaterial({ color: "#fff7df" }),
      );
      flagPole.position.set(radius * 0.5, 0.83, -radius * 0.45);
      island.add(flagPole);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.27, 0.15, 0.035),
        new THREE.MeshStandardMaterial({ color: point.current ? "#6944cf" : "#f3a448" }),
      );
      flag.position.set(radius * 0.62, 1.02, -radius * 0.45);
      island.add(flag);
      scene.add(island);
      markers.set(point.id, island);
      pickTargets.push(lower, shore, grass);
    });

    const start = new THREE.Vector3(-4.8, 0.04, 3.0);
    const finish = new THREE.Vector3(4.8, 0.04, -3.0);
    const routePoints = [
      start,
      ...positions.map(({ x, z }) => new THREE.Vector3(x, 0.06, z)),
      finish,
    ];
    const makeRoute = (color: string, y: number, opacity: number): THREE.Mesh => {
      const curve = new THREE.CatmullRomCurve3(
        routePoints.map((point) => new THREE.Vector3(point.x, y, point.z)),
      );
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(32, total * 10), 0.035, 7, false),
        new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity }),
      );
      scene.add(mesh);
      return mesh;
    };
    makeRoute(preview ? "#a795df" : "#6944cf", 0.04, preview ? 0.5 : 0.95);
    if (preview) makeRoute("#7959da", 0.07, 0.86);

    const port = new THREE.Group();
    port.position.set(start.x, 0, start.z);
    const wood = new THREE.MeshStandardMaterial({ color: "#9b704d", roughness: 0.94 });
    const dock = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.58), wood);
    dock.position.set(0.1, 0.16, 0.15);
    dock.castShadow = true;
    dock.receiveShadow = true;
    port.add(dock);
    for (let index = -1; index <= 1; index++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 7), wood);
      post.position.set(index * 0.48 + 0.1, 0.1, index === 0 ? 0.43 : -0.11);
      post.castShadow = true;
      port.add(post);
    }
    const boat = new THREE.Group();
    boat.position.set(0.86, 0.08, -0.42);
    const hull = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 12, 8),
      new THREE.MeshStandardMaterial({ color: "#745641", roughness: 0.85 }),
    );
    hull.scale.set(1.45, 0.34, 0.62);
    boat.add(hull);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.035, 0.8, 6),
      new THREE.MeshStandardMaterial({ color: "#f3e8cf", roughness: 0.8 }),
    );
    mast.position.y = 0.28;
    boat.add(mast);
    const sail = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.58, 3),
      new THREE.MeshStandardMaterial({ color: "#fff7df", side: THREE.DoubleSide, roughness: 0.9 }),
    );
    sail.position.set(0.14, 0.35, 0.02);
    sail.rotation.z = Math.PI / 2;
    boat.add(sail);
    port.add(boat);
    scene.add(port);

    const lighthouse = new THREE.Group();
    lighthouse.position.set(finish.x, 0, finish.z);
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.62, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: "#f8dea7", roughness: 1 }),
    );
    stone.position.y = 0.1;
    lighthouse.add(stone);
    const towerMaterial = new THREE.MeshStandardMaterial({ color: "#f8f0dd", roughness: 0.82 });
    const redMaterial = new THREE.MeshStandardMaterial({ color: "#d56c5e", roughness: 0.86 });
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.29, 0.48, 10), redMaterial);
    towerBase.position.y = 0.44;
    const towerMiddle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.22, 0.46, 10),
      towerMaterial,
    );
    towerMiddle.position.y = 0.91;
    const towerTop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.35, 10), redMaterial);
    towerTop.position.y = 1.3;
    for (const piece of [towerBase, towerMiddle, towerTop]) {
      piece.castShadow = true;
      lighthouse.add(piece);
    }
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.26, 0.34),
      new THREE.MeshStandardMaterial({
        color: "#ffe6a0",
        emissive: phase === "night" ? "#ffd46b" : "#000000",
        emissiveIntensity: phase === "night" ? 1.6 : 0,
      }),
    );
    lantern.position.y = 1.61;
    lighthouse.add(lantern);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.2, 8), redMaterial);
    roof.position.y = 1.84;
    lighthouse.add(roof);
    const lightBeam = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 1.05, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffe9aa",
        transparent: true,
        opacity: phase === "night" ? 0.16 : 0,
        side: THREE.DoubleSide,
      }),
    );
    lightBeam.position.set(0, 1.54, 0.58);
    lightBeam.rotation.x = Math.PI / 2;
    lighthouse.add(lightBeam);
    scene.add(lighthouse);

    const campus = new THREE.Group();
    campus.position.set(start.x - 0.15, 0, start.z - 1.3);
    const campusBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.2, 1.35),
      new THREE.MeshStandardMaterial({ color: "#d7c7a0", roughness: 0.95 }),
    );
    campusBase.position.y = 0.12;
    campusBase.receiveShadow = true;
    campus.add(campusBase);
    const buildingMaterial = new THREE.MeshStandardMaterial({
      color: campusSchoolId === "sspu" ? "#eee5d1" : "#f0dfbc",
      roughness: 0.86,
    });
    const roofMaterial = new THREE.MeshStandardMaterial({
      color: campusSchoolId === "sspu" ? "#377a92" : "#b77954",
      roughness: 0.8,
    });
    const addWing = (x: number, width: number, height: number, z: number): void => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.54), buildingMaterial);
      wing.position.set(x, 0.22 + height / 2, z);
      wing.castShadow = true;
      wing.receiveShadow = true;
      campus.add(wing);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.1, 0.64), roofMaterial);
      roof.position.set(x, 0.25 + height, z);
      roof.castShadow = true;
      campus.add(roof);
      for (let windowIndex = 0; windowIndex < Math.max(2, Math.floor(width * 2)); windowIndex++) {
        const windowMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.13, 0.025),
          new THREE.MeshBasicMaterial({ color: phase === "night" ? "#ffe49a" : "#75afc1" }),
        );
        windowMesh.position.set(
          x - width * 0.4 + (windowIndex * width * 0.8) / Math.max(1, Math.floor(width * 2) - 1),
          0.38 + height * 0.58,
          z + 0.28,
        );
        campus.add(windowMesh);
      }
    };
    if (campusSchoolId === "sspu") {
      // Procedural low-poly campus landmark; no external model or texture is downloaded.
      addWing(-0.78, 1.0, 0.68, 0);
      addWing(0.78, 1.0, 0.68, 0);
      addWing(0, 0.78, 0.96, -0.04);
      const entrance = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.32), roofMaterial);
      entrance.position.set(0, 0.35, 0.32);
      campus.add(entrance);
    } else {
      addWing(0, 1.1, 0.58, 0);
    }
    const signCanvas = document.createElement("canvas");
    signCanvas.width = 512;
    signCanvas.height = 128;
    const signContext = signCanvas.getContext("2d");
    if (signContext) {
      signContext.fillStyle = "#285b71";
      signContext.fillRect(0, 0, signCanvas.width, signCanvas.height);
      signContext.fillStyle = "#ffffff";
      signContext.font = "bold 34px sans-serif";
      signContext.textAlign = "center";
      signContext.textBaseline = "middle";
      signContext.fillText(
        campusSchoolName ?? "校园港口",
        signCanvas.width / 2,
        signCanvas.height / 2,
        490,
      );
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.38),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas) }),
      );
      sign.position.set(0, 1.08, 0.34);
      campus.add(sign);
    }
    scene.add(campus);

    const whale = new THREE.Group();
    const blue = new THREE.MeshStandardMaterial({ color: "#438fd0", roughness: 0.62 });
    const pale = new THREE.MeshStandardMaterial({ color: "#e8fbf6", roughness: 0.78 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), blue);
    body.scale.set(1.35, 0.68, 0.78);
    whale.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 12), pale);
    belly.scale.set(1.25, 0.39, 0.75);
    belly.position.y = -0.13;
    whale.add(belly);
    whale.userData.assistant = true;
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), blue);
    tail.scale.set(1.3, 0.3, 1.5);
    tail.position.set(-0.5, 0.04, 0);
    whale.add(tail);
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshBasicMaterial({ color: "#17354c" }),
    );
    eye.position.set(0.32, 0.17, 0.22);
    whale.add(eye);
    const initialPosition = positions.find((_, index) => pointData[index]!.current) ??
      positions[0] ?? { x: -4, z: 0 };
    whale.position.set(initialPosition.x, 0.78, initialPosition.z + 0.92);
    whaleRef.current = whale;
    scene.add(whale);
    pickTargets.push(body, belly);

    if (pointData.some((point) => point.proposed)) {
      pointData.forEach((point, index) => {
        if (!point.proposed) return;
        const marker = new THREE.Mesh(
          new THREE.TorusGeometry(0.82, 0.055, 8, 32),
          new THREE.MeshBasicMaterial({ color: "#e79432" }),
        );
        marker.rotation.x = Math.PI / 2;
        marker.position.set(positions[index]!.x, 0.75, positions[index]!.z);
        scene.add(marker);
      });
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hoveredId = "";
    const resolveHit = (event: PointerEvent): THREE.Object3D | null | undefined => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(pickTargets, false)[0]?.object.parent;
    };
    const onPointerMove = (event: PointerEvent): void => {
      const hit = resolveHit(event);
      const stageId = hit?.userData.stageId;
      const nextId = typeof stageId === "string" ? stageId : "";
      renderer.domElement.style.cursor = nextId || hit?.userData.assistant ? "pointer" : "grab";
      if (nextId !== hoveredId) {
        hoveredId = nextId;
        hover.current(nextId);
      }
    };
    const onPointerLeave = (): void => {
      hoveredId = "";
      renderer.domElement.style.cursor = "grab";
      hover.current("");
    };
    const onPointer = (event: PointerEvent): void => {
      const hit = resolveHit(event);
      const stageId = hit?.userData.stageId;
      if (typeof stageId === "string") {
        select.current(stageId);
      } else if (hit?.userData.assistant && goalId) {
        window.dispatchEvent(new CustomEvent("study-assistant:open", { detail: goalId }));
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      focusTarget.copy(overviewTarget);
      focusPosition.copy(overviewPosition);
    };
    renderer.domElement.addEventListener("click", onPointer);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);
    renderer.domElement.addEventListener("keydown", onKeyDown);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      "aria-label",
      "备考航线三维场景；悬停查看阶段，点击选择，按 Escape 回到全景",
    );
    const onLost = (event: Event): void => {
      event.preventDefault();
      fallback.current();
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);

    let frame = 0;
    let lastTime = 0;
    let visible = !document.hidden;
    let inView = true;
    let stopped = false;
    let frameQuality = { lowSince: null as number | null, degraded: false };
    let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onVisibility = (): void => {
      visible = !document.hidden;
      lastTime = 0;
      scheduleFrame();
    };
    const onMotion = (event: MediaQueryListEvent): void => {
      reduced = event.matches;
      scheduleFrame();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", onMotion);
    const animate = (time: number): void => {
      if (stopped) {
        frame = 0;
        return;
      }
      if (!visible || reduced) {
        frame = 0;
        if (visible && reduced) renderer.render(scene, camera);
        return;
      }
      frame = window.requestAnimationFrame(animate);
      if (lastTime && time - lastTime < 30) return;
      if (lastTime) {
        const fps = 1000 / (time - lastTime);
        const quality = updateVoyageFrameQuality(frameQuality, time, fps);
        frameQuality = quality.state;
        if (quality.action === "reduce-resolution") renderer.setPixelRatio(1);
        if (quality.action === "fallback") fallback.current();
      }
      lastTime = time;
      const vertices = oceanGeometry.getAttribute("position");
      for (let index = 0; index < vertices.count; index++) {
        const x = oceanBase[index * 3]!;
        const z = oceanBase[index * 3 + 2]!;
        vertices.setY(
          index,
          Math.sin(x * 0.75 + time * 0.0005) * 0.035 + Math.cos(z * 0.7 + time * 0.00035) * 0.025,
        );
      }
      vertices.needsUpdate = true;
      oceanGeometry.computeVertexNormals();
      whale.position.y = 0.78 + Math.sin(time * 0.0012) * 0.035;
      tail.rotation.y = Math.sin(time * 0.002) * 0.12;
      camera.position.lerp(focusPosition, 0.08);
      const currentTarget = new THREE.Vector3();
      camera.getWorldDirection(currentTarget);
      const lookTarget = camera.position.clone().add(currentTarget.multiplyScalar(12));
      lookTarget.lerp(focusTarget, 0.08);
      camera.lookAt(lookTarget);
      if (markers.has(selectedId ?? "")) {
        for (const [id, island] of markers) {
          const target = id === selectedId ? 1.08 : 1;
          island.scale.lerp(new THREE.Vector3(target, target, target), 0.12);
        }
      }
      renderer.render(scene, camera);
    };
    const scheduleFrame = (): void => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (stopped || !visible || !inView) {
        container.dataset.animationState = "paused";
        return;
      }
      if (reduced) {
        container.dataset.animationState = "static";
        renderer.render(scene, camera);
      } else {
        container.dataset.animationState = "running";
        frame = window.requestAnimationFrame(animate);
      }
    };
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? false;
      if (!inView) lastTime = 0;
      scheduleFrame();
    });
    intersection.observe(container);
    const resize = new ResizeObserver(() => {
      const nextWidth = Math.max(1, container.clientWidth);
      const nextHeight = Math.max(1, container.clientHeight);
      camera.left = -frustumWidth / 2;
      camera.right = frustumWidth / 2;
      camera.top = (frustumWidth * nextHeight) / nextWidth / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
      renderer.render(scene, camera);
    });
    resize.observe(container);
    renderer.render(scene, camera);
    if (!reduced && visible) frame = window.requestAnimationFrame(animate);
    renderer.domElement.dataset.rendered = "true";

    return () => {
      stopped = true;
      container.dataset.animationState = "disposed";
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
      renderer.domElement.removeEventListener("click", onPointer);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("keydown", onKeyDown);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => {
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture) value.dispose();
          }
          material.dispose();
        });
      });
      if (whaleRef.current === whale) whaleRef.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    const whale = whaleRef.current;
    if (!whale) return;
    const materials: THREE.Material[] = [];
    whale.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const values = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of values) {
        material.transparent = true;
        materials.push(material);
      }
    });
    const motionReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (motionReduced) {
      const opacity = assistantOpen ? 0 : 1;
      for (const material of materials) material.opacity = opacity;
      whale.visible = !assistantOpen;
      return;
    }
    whale.visible = true;
    const startOpacity = assistantOpen ? 1 : 0;
    const endOpacity = assistantOpen ? 0 : 1;
    for (const material of materials) material.opacity = startOpacity;
    const startedAt = performance.now();
    let frame = 0;
    const fade = (now: number): void => {
      const progress = Math.min(1, (now - startedAt) / 260);
      const opacity = startOpacity + (endOpacity - startOpacity) * progress;
      for (const material of materials) material.opacity = opacity;
      if (progress < 1) frame = window.requestAnimationFrame(fade);
      else whale.visible = !assistantOpen;
    };
    frame = window.requestAnimationFrame(fade);
    return () => window.cancelAnimationFrame(frame);
  }, [assistantOpen, signature]);

  return (
    <div
      ref={host}
      className="absolute inset-0 overflow-hidden"
      aria-hidden="true"
      data-testid="voyage-3d-canvas"
      data-phase={phase}
    />
  );
}
