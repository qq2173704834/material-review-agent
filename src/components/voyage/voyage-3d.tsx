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
  const whaleRef = useRef<THREE.Group | null>(null);
  const sceneApi = useRef<{
    selectedId?: string;
    setSelected: (id?: string) => void;
    resetView: () => void;
    handoff: (open: boolean) => void;
    playProgress: (kind: "none" | "celebrate" | "advance", fromIndex?: number) => void;
  } | null>(null);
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
  const pointData = points.map(({ id, name, complete, current, selected, proposed, merged }) => ({
    id,
    name,
    complete,
    current,
    selected,
    proposed,
    merged,
  }));
  const signature = JSON.stringify([
    pointData,
    preview,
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
      dawn: {
        sky: "#efc1a9",
        fog: "#f5ded0",
        shallow: "#c1eee1",
        deep: "#538faf",
        highlight: "#ffe1b1",
        ambient: "#f5e6dd",
      },
      day: {
        sky: "#8fd6df",
        fog: "#bcefeb",
        shallow: "#a2e8de",
        deep: "#367eb9",
        highlight: "#fff9df",
        ambient: "#f5ffff",
      },
      sunset: {
        sky: "#db9a92",
        fog: "#eed0b8",
        shallow: "#9bdfd4",
        deep: "#5059a6",
        highlight: "#ffcb83",
        ambient: "#f3d9c6",
      },
      night: {
        sky: "#183251",
        fog: "#2c506c",
        shallow: "#498f9e",
        deep: "#1b315f",
        highlight: "#b4dfff",
        ambient: "#abc4e5",
      },
    };
    const palette = palettes[phase];
    scene.background = new THREE.Color(palette.sky);
    scene.fog = new THREE.Fog(palette.fog, 26, 52);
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
    const islandRadii = positions.map(() => (total === 1 ? 1.65 : total <= 5 ? 1.1 : 0.78));

    const oceanY = -0.12;
    const oceanGeometry = new THREE.PlaneGeometry(1, 1, 64, 40);
    oceanGeometry.rotateX(-Math.PI / 2);
    const oceanBase = Float32Array.from(oceanGeometry.getAttribute("position").array);
    const oceanUniforms = {
      uShallow: { value: new THREE.Color(palette.shallow) },
      uDeep: { value: new THREE.Color(palette.deep) },
      uHighlight: { value: new THREE.Color(palette.highlight) },
      uIslands: {
        value: positions.map(
          (point, index) => new THREE.Vector3(point.x, point.z, islandRadii[index]!),
        ),
      },
      uOceanSpan: { value: new THREE.Vector2(1, 1) },
      uOceanCenter: { value: new THREE.Vector2(0, 0) },
      uRight: { value: new THREE.Vector2(1, 0) },
      uForward: { value: new THREE.Vector2(0, 1) },
      uPixelScale: { value: 0.03 },
      uWaterGain: { value: phase === "night" ? 1.65 : 0.73 },
      uBandX: { value: 0 },
      uTime: { value: 0 },
      uStreakCount: { value: width < 768 ? 6 : 14 },
    };
    const oceanMaterial = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.34,
      metalness: 0.02,
      flatShading: false,
      fog: false,
    });
    oceanMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, oceanUniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vOceanWorld;")
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\nvOceanWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
#define OCEAN_ISLANDS ${positions.length}
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uHighlight;
uniform vec3 uIslands[OCEAN_ISLANDS];
uniform vec2 uOceanSpan;
uniform vec2 uOceanCenter;
uniform vec2 uRight;
uniform vec2 uForward;
uniform float uPixelScale;
uniform float uWaterGain;
uniform float uBandX;
uniform float uTime;
uniform float uStreakCount;
varying vec3 vOceanWorld;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
vec2 oceanLocal = vOceanWorld.xz - uOceanCenter;
float shallow = 0.0;
for (int i = 0; i < OCEAN_ISLANDS; i++) {
  vec3 island = uIslands[i];
  float d = length(oceanLocal - island.xy) - island.z;
  shallow = max(shallow, 1.0 - smoothstep(0.0, island.z * 0.35, max(d, 0.0)));
}
vec3 waterColor = mix(uDeep, uShallow, shallow);
float streak = 0.0;
for (int i = 0; i < 16; i++) {
  if (float(i) >= uStreakCount) break;
  float seed = float(i);
  float along = (fract(sin(seed * 12.9898) * 43758.5453) - 0.5) * uOceanSpan.x * 0.14;
  float across = (fract(sin(seed * 78.233) * 19341.123) - 0.5) * uOceanSpan.y * 0.78;
  vec2 center = vec2(uBandX, 0.0) + uRight * along + uForward * across;
  float near = dot(oceanLocal, uForward) / max(uOceanSpan.y, 0.001) + 0.5;
  float thick = 0.6 + 0.8 * near;
  float halfW = mix(3.0, 11.0, fract(sin(seed * 39.346) * 28411.91)) * uPixelScale * thick;
  float halfL = mix(8.0, 30.0, fract(sin(seed * 11.135) * 19871.77)) * uPixelScale;
  float wave = 0.5 + 0.5 * sin(uTime * 1.5707963 + seed * 1.7);
  float alpha = mix(0.08, 0.22, wave) * (1.0 - shallow * 0.8);
  vec2 delta = oceanLocal - center;
  float shape = (1.0 - smoothstep(halfL * 0.55, halfL, abs(dot(delta, uRight))))
              * (1.0 - smoothstep(halfW * 0.55, halfW, abs(dot(delta, uForward))));
  streak += shape * alpha;
}
waterColor = mix(waterColor, uHighlight, clamp(streak, 0.0, 0.28));
diffuseColor.rgb = waterColor * uWaterGain;`,
        );
    };
    const ocean = new THREE.Mesh(oceanGeometry, oceanMaterial);
    ocean.position.y = oceanY;
    ocean.receiveShadow = true;
    scene.add(ocean);
    const fitOcean = (viewWidth: number, viewHeight: number): void => {
      camera.left = -frustumWidth / 2;
      camera.right = frustumWidth / 2;
      camera.top = (frustumWidth * viewHeight) / viewWidth / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      const zoomOut = camera.clone();
      zoomOut.left = camera.left * 1.08;
      zoomOut.right = camera.right * 1.08;
      zoomOut.top = camera.top * 1.08;
      zoomOut.bottom = camera.bottom * 1.08;
      zoomOut.updateProjectionMatrix();
      zoomOut.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const activeCamera of [camera, zoomOut]) {
        for (const [nx, ny] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ] as const) {
          ray.setFromCamera(new THREE.Vector2(nx, ny), activeCamera);
          const direction = ray.ray.direction;
          if (Math.abs(direction.y) < 1e-6) continue;
          const distance = (oceanY - ray.ray.origin.y) / direction.y;
          if (distance <= 0) continue;
          const x = ray.ray.origin.x + direction.x * distance;
          const z = ray.ray.origin.z + direction.z * distance;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z);
          maxZ = Math.max(maxZ, z);
        }
      }
      const spanX = Math.max(4, maxX - minX) * 1.12;
      const spanZ = Math.max(4, maxZ - minZ) * 1.12;
      const centerX = (minX + maxX) / 2;
      const centerZ = (minZ + maxZ) / 2;
      ocean.scale.set(spanX, 1, spanZ);
      ocean.position.set(centerX, oceanY, centerZ);
      oceanUniforms.uOceanSpan.value.set(spanX, spanZ);
      oceanUniforms.uOceanCenter.value.set(centerX, centerZ);
      oceanUniforms.uBandX.value = spanX * 0.12;
      oceanUniforms.uPixelScale.value = spanX / viewWidth;
      oceanUniforms.uStreakCount.value = viewWidth < 768 ? 6 : 14;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      right.y = 0;
      right.normalize();
      const forward = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
      forward.y = 0;
      forward.normalize();
      oceanUniforms.uRight.value.set(right.x, right.z);
      oceanUniforms.uForward.value.set(forward.x, forward.z);
    };
    fitOcean(width, height);
    const rockMaterial = new THREE.MeshStandardMaterial({
      color: "#506390",
      roughness: 0.9,
      metalness: 0.04,
    });
    const sandMaterial = new THREE.MeshStandardMaterial({
      color: "#ffe1a8",
      roughness: 0.93,
      metalness: 0.02,
    });
    const grassMaterial = new THREE.MeshStandardMaterial({
      color: "#53b997",
      roughness: 0.86,
      metalness: 0.03,
    });
    const futureGrassMaterial = new THREE.MeshStandardMaterial({
      color: "#8fcab8",
      roughness: 0.9,
      metalness: 0.02,
    });
    const treeMaterial = new THREE.MeshStandardMaterial({ color: "#4fb482", roughness: 0.88 });
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: "#926a45", roughness: 0.94 });
    const creamMaterial = new THREE.MeshStandardMaterial({ color: "#f7e9cf", roughness: 0.9 });
    const tealRoofMaterial = new THREE.MeshStandardMaterial({ color: "#4e9aa8", roughness: 0.82 });
    const terracottaMaterial = new THREE.MeshStandardMaterial({
      color: "#b77954",
      roughness: 0.88,
    });
    const orangeMaterial = new THREE.MeshStandardMaterial({ color: "#e89a5b", roughness: 0.84 });
    const purpleMaterial = new THREE.MeshStandardMaterial({ color: "#6d4fd8", roughness: 0.8 });
    const whiteMaterial = new THREE.MeshStandardMaterial({ color: "#fffaf0", roughness: 0.85 });
    const poleMaterial = new THREE.MeshStandardMaterial({ color: "#fff7df", roughness: 0.85 });
    const foamMaterial = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const flagMaterial = new THREE.MeshStandardMaterial({ color: "#6d4fd8", roughness: 0.8 });
    const completeFlagMaterial = new THREE.MeshStandardMaterial({
      color: "#2ea98b",
      roughness: 0.8,
    });
    const futureFlagMaterial = new THREE.MeshStandardMaterial({
      color: "#8fcab8",
      roughness: 0.88,
    });
    const nightWindowMaterial = new THREE.MeshBasicMaterial({ color: "#ffd2a6" });
    const trunkGeometry = new THREE.CylinderGeometry(0.07, 0.1, 0.42, 7);
    const crownGeometry = new THREE.DodecahedronGeometry(0.28, 1);
    const poleGeometry = new THREE.CylinderGeometry(0.024, 0.024, 0.62, 6);
    const flagGeometry = new THREE.BoxGeometry(0.27, 0.15, 0.035);
    const foamGeometry = new THREE.TorusGeometry(1.08, 0.016, 4, 12, 0.52);

    const hashId = (value: string): number => {
      let hash = 2166136261;
      for (let index = 0; index < value.length; index++) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    };
    const makeContour = (
      seed: number,
      radius: number,
      offsetX = 0,
      offsetZ = 0,
    ): THREE.Vector2[] => {
      const archetype = seed % 3;
      const heading = ((seed >>> 4) % 24) * (Math.PI / 12);
      return Array.from({ length: 14 }, (_, index) => {
        const angle = (index / 14) * Math.PI * 2;
        const wobble =
          0.96 + 0.06 * Math.sin(index * 2.3 + seed) + 0.04 * Math.cos(index * 3.7 + seed * 0.5);
        let profile = 1;
        if (archetype === 0) profile -= 0.1 * Math.max(0, Math.cos(angle - heading));
        else if (archetype === 1) profile += 0.08 * Math.cos(2 * (angle - heading));
        else profile += 0.1 * Math.max(0, Math.cos(angle - heading));
        const scaled = radius * Math.min(1.1, Math.max(0.88, wobble * profile));
        return new THREE.Vector2(
          Math.cos(angle) * scaled + offsetX,
          Math.sin(angle) * scaled + offsetZ,
        );
      });
    };
    const extrudeLayer = (
      contour: THREE.Vector2[],
      depth: number,
      material: THREE.Material,
    ): THREE.Mesh => {
      const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(contour), {
        depth,
        bevelEnabled: false,
        curveSegments: 1,
      });
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    const addTree = (parent: THREE.Group, x: number, z: number, height: number): void => {
      const scale = height / 0.78;
      const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
      trunk.position.set(x, height * 0.28, z);
      trunk.scale.setScalar(scale);
      trunk.castShadow = true;
      parent.add(trunk);
      const crown = new THREE.Mesh(crownGeometry, treeMaterial);
      crown.position.set(x, height * 0.74, z);
      crown.scale.set(scale * 1.3, scale, scale * 1.2);
      crown.castShadow = true;
      parent.add(crown);
    };
    type IslandTheme = "library" | "reading" | "listening" | "writing" | "clock" | "gable";
    const themeRules: { theme: IslandTheme; pattern: RegExp }[] = [
      { theme: "library", pattern: /基础|入门/u },
      { theme: "reading", pattern: /阅读|精读|泛读/u },
      { theme: "listening", pattern: /听力/u },
      { theme: "writing", pattern: /写作/u },
      { theme: "clock", pattern: /模拟|冲刺/u },
    ];
    const addBuilding = (
      parent: THREE.Group,
      theme: IslandTheme,
      radius: number,
      topY: number,
      compact: boolean,
    ): void => {
      const house = new THREE.Group();
      house.position.set(-radius * 0.16, topY, radius * 0.12);
      const height = radius * 0.65;
      const width = radius * 0.52;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(width, height * 0.72, width * 0.82),
        creamMaterial,
      );
      body.position.y = height * 0.36;
      body.castShadow = true;
      house.add(body);
      if (theme === "library") {
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(width * 1.08, height * 0.14, width * 0.9),
          tealRoofMaterial,
        );
        roof.position.y = height * 0.79;
        roof.castShadow = true;
        house.add(roof);
        if (!compact) {
          for (let bay = -1; bay <= 1; bay++) {
            const window = new THREE.Mesh(
              new THREE.BoxGeometry(width * 0.16, height * 0.26, 0.02),
              phase === "night" ? nightWindowMaterial : tealRoofMaterial,
            );
            window.position.set(bay * width * 0.27, height * 0.36, width * 0.42);
            house.add(window);
          }
        }
      } else if (theme === "reading") {
        const leftPage = new THREE.Mesh(
          new THREE.BoxGeometry(width * 0.52, height * 0.12, width * 0.78),
          whiteMaterial,
        );
        leftPage.position.set(-width * 0.27, height * 0.82, 0);
        leftPage.rotation.z = 0.32;
        leftPage.castShadow = true;
        house.add(leftPage);
        const rightPage = new THREE.Mesh(
          new THREE.BoxGeometry(width * 0.52, height * 0.12, width * 0.78),
          whiteMaterial,
        );
        rightPage.position.set(width * 0.27, height * 0.82, 0);
        rightPage.rotation.z = -0.32;
        rightPage.castShadow = true;
        house.add(rightPage);
        const spine = new THREE.Mesh(
          new THREE.BoxGeometry(width * 0.1, height * 0.2, width * 0.84),
          purpleMaterial,
        );
        spine.position.y = height * 0.77;
        house.add(spine);
      } else if (theme === "listening") {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(width * 0.44, height * 0.07, 6, 16, Math.PI),
          orangeMaterial,
        );
        band.position.y = height * 0.72;
        band.castShadow = true;
        house.add(band);
        for (const side of [-1, 1]) {
          const cup = new THREE.Mesh(
            new THREE.CylinderGeometry(height * 0.14, height * 0.14, height * 0.16, 10),
            orangeMaterial,
          );
          cup.rotation.z = Math.PI / 2;
          cup.position.set(side * width * 0.44, height * 0.68, 0);
          cup.castShadow = true;
          house.add(cup);
        }
      } else if (theme === "writing") {
        const holder = new THREE.Mesh(
          new THREE.CylinderGeometry(width * 0.26, width * 0.22, height * 0.62, 10),
          purpleMaterial,
        );
        holder.position.y = height * 0.4;
        holder.castShadow = true;
        house.add(holder);
        const quill = new THREE.Mesh(
          new THREE.ConeGeometry(width * 0.09, height * 0.75, 6),
          whiteMaterial,
        );
        quill.position.set(width * 0.08, height * 0.92, 0);
        quill.rotation.z = -0.28;
        quill.castShadow = true;
        house.add(quill);
      } else if (theme === "clock") {
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(width * 0.62, height * 0.3, 4),
          terracottaMaterial,
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = height * 0.87;
        roof.castShadow = true;
        house.add(roof);
        const dial = new THREE.Mesh(
          new THREE.CylinderGeometry(width * 0.2, width * 0.2, 0.03, 12),
          whiteMaterial,
        );
        dial.rotation.x = Math.PI / 2;
        dial.position.set(0, height * 0.5, width * 0.43);
        house.add(dial);
      } else {
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(width * 0.66, height * 0.34, 4),
          terracottaMaterial,
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = height * 0.87;
        roof.castShadow = true;
        house.add(roof);
      }
      parent.add(house);
    };

    const selectionArcs = new Map<string, THREE.Object3D>();
    pointData.forEach((point, index) => {
      const position = positions[index]!;
      const island = new THREE.Group();
      island.position.set(position.x, 0, position.z);
      island.userData.stageId = point.id;
      const radius = islandRadii[index]!;
      const seed = hashId(point.id);
      const contour = makeContour(seed, radius);
      const lower = extrudeLayer(contour, 0.26, rockMaterial);
      lower.position.y = 0.02;
      island.add(lower);
      const sandContour = makeContour(seed, radius * 0.9);
      const shore = extrudeLayer(sandContour, 0.12, sandMaterial);
      shore.position.y = 0.28;
      island.add(shore);
      const grassContour = makeContour(seed + 7, radius * 0.78, radius * 0.12, -radius * 0.05);
      const grass = extrudeLayer(
        grassContour,
        0.14,
        point.complete || point.current ? grassMaterial : futureGrassMaterial,
      );
      grass.position.y = 0.4;
      island.add(grass);

      const foamHeading = ((seed >>> 8) % 24) * (Math.PI / 12);
      for (const arc of [0, (Math.PI * 2) / 3]) {
        const foam = new THREE.Mesh(foamGeometry, foamMaterial);
        foam.scale.setScalar(radius);
        foam.rotation.x = -Math.PI / 2;
        foam.rotation.z = foamHeading + arc;
        foam.position.y = 0.035;
        island.add(foam);
      }

      const compact = total >= 6;
      addTree(island, -radius * 0.38, -radius * 0.28, radius * 0.4);
      if (!compact) {
        addTree(island, radius * 0.36, -radius * 0.12, radius * 0.28);
        addTree(island, radius * 0.08, radius * 0.42, radius * 0.18);
      }
      const matchedThemes = point.merged
        ? []
        : themeRules.filter(({ pattern }) => pattern.test(point.name));
      const theme: IslandTheme = matchedThemes.length === 1 ? matchedThemes[0]!.theme : "gable";
      addBuilding(island, theme, radius, 0.54, compact);

      const flagPole = new THREE.Mesh(poleGeometry, poleMaterial);
      flagPole.position.set(radius * 0.5, 0.82, -radius * 0.44);
      island.add(flagPole);
      const flag = new THREE.Mesh(
        flagGeometry,
        point.current ? flagMaterial : point.complete ? completeFlagMaterial : futureFlagMaterial,
      );
      flag.position.set(radius * 0.62, 1.02, -radius * 0.44);
      island.add(flag);
      if (point.complete) {
        const checkA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.04), whiteMaterial);
        checkA.position.set(radius * 0.58, 1.01, -radius * 0.41);
        checkA.rotation.z = -0.7;
        island.add(checkA);
        const checkB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.04), whiteMaterial);
        checkB.position.set(radius * 0.64, 1.04, -radius * 0.41);
        checkB.rotation.z = 0.7;
        island.add(checkB);
      }
      const arcPoints = contour
        .slice(1, 6)
        .map((vertex) => new THREE.Vector3(vertex.x * 1.08, 0.05, -vertex.y * 1.08));
      const arcCurve = new THREE.CatmullRomCurve3(arcPoints);
      const arc = new THREE.Mesh(
        new THREE.TubeGeometry(arcCurve, 12, 0.018, 6, false),
        new THREE.MeshBasicMaterial({
          color: "#6d4fd8",
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      arc.visible = false;
      arc.raycast = () => {};
      island.add(arc);
      selectionArcs.set(point.id, arc);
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
        emissive: phase === "night" ? "#ffd2a6" : "#000000",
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
          new THREE.MeshBasicMaterial({ color: phase === "night" ? "#ffd2a6" : "#75afc1" }),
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
    const whaleBack = new THREE.MeshStandardMaterial({ color: "#39bbd1", roughness: 0.66 });
    const whaleSide = new THREE.MeshStandardMaterial({ color: "#238ab8", roughness: 0.7 });
    const whalePale = new THREE.MeshStandardMaterial({ color: "#f6fdff", roughness: 0.8 });
    const whaleInk = new THREE.MeshStandardMaterial({ color: "#154964", roughness: 0.78 });
    const whaleBlush = new THREE.MeshStandardMaterial({ color: "#ffaeaa", roughness: 0.86 });
    const whaleFold = new THREE.MeshStandardMaterial({ color: "#bfe3f0", roughness: 0.85 });
    const whaleShadow = new THREE.MeshBasicMaterial({
      color: "#0f3b4a",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const whaleRipple = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const whaleScale = (viewWidth: number): number => (viewWidth < 768 ? 2.4 : 1.85);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 22, 16), whaleSide);
    body.scale.set(1, 0.76, 0.72);
    body.castShadow = true;
    whale.add(body);
    const backDome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 14), whaleBack);
    backDome.scale.set(0.98, 0.66, 0.68);
    backDome.position.set(0, 0.08, -0.02);
    whale.add(backDome);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.44, 18, 12), whalePale);
    belly.scale.set(0.9, 0.4, 0.64);
    belly.position.set(0, -0.17, 0.17);
    whale.add(belly);
    const face = new THREE.Group();
    face.rotation.y = Math.PI / 9;
    whale.add(face);
    const eyes: THREE.Mesh[] = [];
    const cheekHighlights: THREE.Mesh[] = [];
    const creases: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), whaleInk);
      eye.position.set(side * 0.16, 0.06, 0.37);
      face.add(eye);
      eyes.push(eye);
      const glint = new THREE.Mesh(
        new THREE.SphereGeometry(0.01, 6, 6),
        new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      );
      glint.position.set(side * 0.16 + 0.012, 0.075, 0.404);
      face.add(glint);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), whaleBlush);
      cheek.scale.set(1, 0.6, 0.35);
      cheek.position.set(side * 0.27, -0.04, 0.35);
      face.add(cheek);
      cheekHighlights.push(cheek);
    }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 12, Math.PI), whaleInk);
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.03, 0.4);
    face.add(smile);
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 8), whalePale);
    hatBand.position.set(0, 0.36, 0);
    hatBand.castShadow = true;
    face.add(hatBand);
    for (const [peakX, peakZ] of [
      [-0.14, 0.02],
      [0, -0.03],
      [0.14, 0.02],
    ] as const) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.14, 3), whalePale);
      peak.position.set(peakX, 0.46, peakZ);
      peak.castShadow = true;
      face.add(peak);
      const crease = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.11, 0.012), whaleFold);
      crease.position.set(peakX + 0.02, 0.45, peakZ + 0.06);
      face.add(crease);
      creases.push(crease);
    }
    const bowLeft = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 3), whaleInk);
    bowLeft.rotation.z = -Math.PI / 2;
    bowLeft.position.set(-0.055, -0.22, 0.39);
    face.add(bowLeft);
    const bowRight = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 3), whaleInk);
    bowRight.rotation.z = Math.PI / 2;
    bowRight.position.set(0.055, -0.22, 0.39);
    face.add(bowRight);
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), whaleInk);
    bowKnot.position.set(0, -0.22, 0.42);
    face.add(bowKnot);
    const fins: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), whaleSide);
      fin.scale.set(0.72, 0.3, 1.05);
      fin.position.set(side * 0.48, -0.15, 0.02);
      fin.rotation.z = side * -0.55;
      fin.castShadow = true;
      whale.add(fin);
      fins.push(fin);
    }
    const tail = new THREE.Group();
    tail.position.set(-0.52, 0.02, 0);
    for (const side of [-1, 1]) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), whaleBack);
      lobe.scale.set(0.95, 0.26, 0.62);
      lobe.position.set(-0.1, 0.02, side * 0.09);
      lobe.rotation.y = side * 0.32;
      lobe.castShadow = true;
      tail.add(lobe);
    }
    whale.add(tail);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), whaleShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.4;
    whale.add(shadow);
    for (const side of [-1, 1]) {
      const ripple = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.008, 4, 10, 0.55), whaleRipple);
      ripple.rotation.x = -Math.PI / 2;
      ripple.rotation.z = side * 0.35;
      ripple.position.set(side * 0.22, -0.38, 0.12);
      whale.add(ripple);
    }
    whale.userData.assistant = true;
    const initialPosition = positions.find((_, index) => pointData[index]!.current) ??
      positions[0] ?? { x: -4, z: 0 };
    const baseWhaleY = 0.62;
    whale.scale.setScalar(whaleScale(width));
    whale.position.set(initialPosition.x, baseWhaleY, initialPosition.z + 0.92);
    const updateWhaleDetail = (viewWidth: number): void => {
      const compact = viewWidth < 768;
      whale.scale.setScalar(whaleScale(viewWidth));
      for (const crease of creases) crease.visible = !compact;
      for (const cheek of cheekHighlights) cheek.visible = !compact;
    };
    updateWhaleDetail(width);
    whaleRef.current = whale;
    scene.add(whale);
    pickTargets.push(body, belly, backDome, ...fins);
    const whaleParts = new Set<THREE.Object3D>([body, belly, backDome, ...fins]);
    const whaleMaterials: THREE.Material[] = [];
    whale.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const values = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of values) {
        material.transparent = true;
        whaleMaterials.push(material);
      }
    });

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

    let frame = 0;
    let lastTime = 0;
    let visible = !document.hidden;
    let inView = true;
    let stopped = false;
    let frameQuality = { lowSince: null as number | null, degraded: false };
    let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let currentSelectedId = selectedId;
    const currentFocus = new THREE.Vector3();
    const targetFocus = new THREE.Vector3();
    const fromFocus = new THREE.Vector3();
    let currentZoom = 1;
    let targetZoom = 1;
    let fromZoom = 1;
    let transitionStart = 0;
    let transitionDuration = 320;
    let parallaxTarget = { x: 0, y: 0 };
    let parallaxCurrent = { x: 0, y: 0 };
    let pointerDown: { x: number; y: number } | null = null;
    const easeOut = (ratio: number): number => 1 - Math.pow(1 - ratio, 4);
    const startTransition = (
      nextFocus: THREE.Vector3,
      nextZoom: number,
      duration: number,
      now: number,
    ): void => {
      fromFocus.copy(currentFocus);
      fromZoom = currentZoom;
      targetFocus.copy(nextFocus);
      targetZoom = nextZoom;
      transitionStart = now;
      transitionDuration = duration;
      if (reduced) {
        currentFocus.copy(targetFocus);
        currentZoom = targetZoom;
        applyCamera();
        renderer.render(scene, camera);
      }
    };
    const focusFor = (id?: string): THREE.Vector3 => {
      const index = pointData.findIndex((point) => point.id === id);
      const position = positions[index];
      if (!position || width < 768) return new THREE.Vector3();
      return new THREE.Vector3(position.x * 0.35, 0, position.z * 0.35);
    };
    const applyCamera = (): void => {
      camera.position.copy(overviewPosition).add(currentFocus);
      camera.zoom = currentZoom;
      camera.updateProjectionMatrix();
      camera.lookAt(overviewTarget.clone().add(currentFocus));
      if (!reduced && width >= 768) {
        const limit = (1.5 * Math.PI) / 180;
        camera.rotation.y += parallaxCurrent.x * limit;
        camera.rotation.x += -parallaxCurrent.y * limit;
      }
    };
    const setSelected = (id?: string, applyCameraFocus = true): void => {
      currentSelectedId = id;
      for (const [stageId, arc] of selectionArcs) arc.visible = stageId === id;
      if (!applyCameraFocus) return;
      const now = performance.now();
      startTransition(focusFor(id), width < 768 ? 1 : id ? 1.12 : 1, width < 768 ? 0 : 320, now);
      if (reduced || !visible || !inView) renderer.render(scene, camera);
    };
    const resetView = (): void => {
      startTransition(new THREE.Vector3(), 1, reduced ? 0 : 320, performance.now());
      if (reduced || !visible || !inView) renderer.render(scene, camera);
    };
    let handoffFrame = 0;
    let whaleOpacity = 1;
    let whaleFadedOut = false;
    let tailWagUntil = 0;
    let swim: { from: THREE.Vector3; to: THREE.Vector3; start: number } | null = null;
    let waveFadeUntil = 0;
    const handoff = (open: boolean): void => {
      window.cancelAnimationFrame(handoffFrame);
      const fromOpacity = whaleOpacity;
      const toOpacity = open ? 0 : 1;
      const duration = open ? 180 : 200;
      tailWagUntil = performance.now() + duration;
      if (reduced) {
        whaleOpacity = toOpacity;
        whaleFadedOut = open;
        whale.visible = !open;
        whale.rotation.y = open ? 0.22 : 0;
        for (const material of whaleMaterials) material.opacity = whaleOpacity;
        renderer.render(scene, camera);
        return;
      }
      whale.visible = true;
      const startedAt = performance.now();
      const step = (now: number): void => {
        const ratio = Math.min(1, (now - startedAt) / duration);
        whaleOpacity = fromOpacity + (toOpacity - fromOpacity) * ratio;
        whale.rotation.y = (open ? 0.22 : 0) * ratio;
        for (const material of whaleMaterials) material.opacity = whaleOpacity;
        if (ratio < 1) handoffFrame = window.requestAnimationFrame(step);
        else {
          whaleFadedOut = open;
          whale.visible = !open;
          whale.rotation.y = open ? 0.22 : 0;
          renderer.render(scene, camera);
        }
      };
      handoffFrame = window.requestAnimationFrame(step);
    };
    const playProgress = (kind: "none" | "celebrate" | "advance", fromIndex?: number): void => {
      if (kind === "celebrate") {
        tailWagUntil = performance.now() + 320;
        return;
      }
      if (kind !== "advance") return;
      const from = positions[fromIndex ?? 0];
      const currentIndex = pointData.findIndex((point) => point.current);
      const to = positions[currentIndex] ?? positions[positions.length - 1];
      if (!from || !to) return;
      const target = new THREE.Vector3(to.x, baseWhaleY, to.z + 0.92);
      if (reduced) {
        whale.position.copy(target);
        renderer.render(scene, camera);
        return;
      }
      swim = {
        from: new THREE.Vector3(from.x, baseWhaleY, from.z + 0.92),
        to: target,
        start: performance.now(),
      };
      waveFadeUntil = performance.now() + 940;
    };
    sceneApi.current = {
      selectedId: currentSelectedId,
      setSelected,
      resetView,
      handoff,
      playProgress,
    };
    setSelected(currentSelectedId, false);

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
      const targets = whaleFadedOut
        ? pickTargets.filter((target) => !whaleParts.has(target))
        : pickTargets;
      return raycaster.intersectObjects(targets, false)[0]?.object.parent;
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
      if (event.pointerType === "mouse" && width >= 768 && !reduced) {
        const rect = renderer.domElement.getBoundingClientRect();
        parallaxTarget = {
          x: Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)),
          y: Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1)),
        };
      }
    };
    const onPointerLeave = (): void => {
      hoveredId = "";
      parallaxTarget = { x: 0, y: 0 };
      renderer.domElement.style.cursor = "grab";
      hover.current("");
    };
    const onPointerDown = (event: PointerEvent): void => {
      pointerDown = { x: event.clientX, y: event.clientY };
    };
    const onPointer = (event: PointerEvent): void => {
      if (pointerDown) {
        const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
        pointerDown = null;
        if (event.pointerType === "touch" && moved > 8) return;
      }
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
      resetView();
    };
    renderer.domElement.addEventListener("click", onPointer);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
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

    const onVisibility = (): void => {
      visible = !document.hidden;
      lastTime = 0;
      scheduleFrame();
    };
    const onMotion = (event: MediaQueryListEvent): void => {
      reduced = event.matches;
      if (reduced) {
        parallaxTarget = { x: 0, y: 0 };
        parallaxCurrent = { x: 0, y: 0 };
      }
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
        return;
      }
      frame = window.requestAnimationFrame(animate);
      if (lastTime && time - lastTime < 30) return;
      const dt = lastTime ? time - lastTime : 16;
      if (lastTime) {
        const fps = 1000 / dt;
        const quality = updateVoyageFrameQuality(frameQuality, time, fps);
        frameQuality = quality.state;
        if (quality.action === "reduce-resolution") renderer.setPixelRatio(1);
        if (quality.action === "fallback") fallback.current();
      }
      lastTime = time;
      if (transitionDuration > 0 && time >= transitionStart) {
        const ratio = Math.min(1, (time - transitionStart) / transitionDuration);
        const eased = easeOut(ratio);
        currentFocus.copy(fromFocus).lerp(targetFocus, eased);
        currentZoom = fromZoom + (targetZoom - fromZoom) * eased;
        if (ratio >= 1) transitionDuration = 0;
      }
      const parallaxEase = 1 - Math.exp(-dt / 110);
      parallaxCurrent.x += (parallaxTarget.x - parallaxCurrent.x) * parallaxEase;
      parallaxCurrent.y += (parallaxTarget.y - parallaxCurrent.y) * parallaxEase;
      applyCamera();
      oceanUniforms.uTime.value = time * 0.001;
      const vertices = oceanGeometry.getAttribute("position");
      for (let index = 0; index < vertices.count; index++) {
        const x = oceanBase[index * 3]! * ocean.scale.x;
        const z = oceanBase[index * 3 + 2]! * ocean.scale.z;
        vertices.setY(
          index,
          Math.sin(x * 0.75 + time * 0.0005) * 0.035 + Math.cos(z * 0.7 + time * 0.00035) * 0.025,
        );
      }
      vertices.needsUpdate = true;
      oceanGeometry.computeVertexNormals();
      const bob = 3 / (width / frustumWidth);
      if (swim) {
        const ratio = Math.min(1, (time - swim.start) / 700);
        const eased = 1 - Math.pow(1 - ratio, 3);
        whale.position.x = swim.from.x + (swim.to.x - swim.from.x) * eased;
        whale.position.z = swim.from.z + (swim.to.z - swim.from.z) * eased;
        whale.position.y = baseWhaleY + Math.sin(ratio * Math.PI) * 0.35;
        if (ratio >= 1) swim = null;
      } else {
        whale.position.y = baseWhaleY + Math.sin((time * Math.PI * 2) / 4800) * bob;
      }
      const wagging = time < tailWagUntil;
      tail.rotation.y = wagging
        ? Math.sin((time * Math.PI * 2) / 220) * ((14 * Math.PI) / 180)
        : Math.sin((time * Math.PI * 2) / 2400) * ((8 * Math.PI) / 180);
      const waveLeft = waveFadeUntil - time;
      whaleRipple.opacity =
        waveFadeUntil > 0 && waveLeft <= 240 ? Math.max(0, 0.42 * (waveLeft / 240)) : 0.42;
      const blinkCycle = (time / 1000) % 6.5;
      const isBlinking = blinkCycle > 6.36 && blinkCycle < 6.5;
      for (const eye of eyes) eye.scale.y = isBlinking ? 0.08 : 1;
      const lift = 4 / (width / frustumWidth);
      const hoverEase = 1 - Math.exp(-dt / 55);
      for (const [id, island] of markers) {
        const targetY = id === hoveredId || id === currentSelectedId ? lift : 0;
        island.position.y += (targetY - island.position.y) * hoverEase;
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
        applyCamera();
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
      fitOcean(nextWidth, nextHeight);
      updateWhaleDetail(nextWidth);
      renderer.setSize(nextWidth, nextHeight);
      applyCamera();
      renderer.render(scene, camera);
    });
    resize.observe(container);
    applyCamera();
    renderer.render(scene, camera);
    if (!reduced && visible && width >= 768) {
      currentZoom = 0.96;
      startTransition(new THREE.Vector3(), 1, 520, performance.now());
    }
    if (!reduced && visible) frame = window.requestAnimationFrame(animate);
    renderer.domElement.dataset.rendered = "true";

    return () => {
      stopped = true;
      container.dataset.animationState = "disposed";
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(handoffFrame);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
      renderer.domElement.removeEventListener("click", onPointer);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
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
      if (sceneApi.current?.setSelected === setSelected) sceneApi.current = null;
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    if (sceneApi.current?.selectedId === selectedId) return;
    if (sceneApi.current) sceneApi.current.selectedId = selectedId;
    sceneApi.current?.setSelected(selectedId);
  }, [selectedId, signature]);

  useEffect(() => {
    sceneApi.current?.handoff(!!assistantOpen);
  }, [assistantOpen, signature]);

  useEffect(() => {
    if (progressEvent && progressEvent !== "none") {
      sceneApi.current?.playProgress(progressEvent, progressFromIndex);
    }
  }, [progressEvent, progressFromIndex, signature]);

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
