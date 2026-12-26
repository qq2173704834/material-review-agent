"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import type { TopicProgress } from "@/lib/server/practice-store";

const TRANSITION_MS = 240;
const BASE_LINE_OPACITY = 0.22;
const SELECTED_LINE_OPACITY = 0.85;
const DIM_FACTOR = 0.75;
const SELECTED_SCALE = 1.35;
const CAMERA_DISTANCE = 9.5;
const IDLE_SWAY = 0.035;

type NodeVisual = {
  dim: number;
  glow: number;
  lineOpacity: number;
  orbitOpacity: number;
  ringOpacity: number;
  scale: number;
};

type StarNode = {
  topic: string;
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  orbit: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  baseColor: THREE.Color;
  visual: NodeVisual;
  from: NodeVisual;
  to: NodeVisual;
};

type SceneHandle = {
  setSelection: (topic: string, immediate: boolean) => void;
  setView: (zoom: number, rotation: number) => void;
  dispose: () => void;
};

const BASE_VISUAL: NodeVisual = {
  dim: 1,
  glow: 0.28,
  lineOpacity: BASE_LINE_OPACITY,
  orbitOpacity: 0,
  ringOpacity: 0,
  scale: 1,
};

function targetVisual(topic: string, selectedTopic: string): NodeVisual {
  if (!selectedTopic) return { ...BASE_VISUAL };
  if (topic === selectedTopic)
    return {
      dim: 1.08,
      glow: 1,
      lineOpacity: SELECTED_LINE_OPACITY,
      orbitOpacity: 0.78,
      ringOpacity: 0.46,
      scale: SELECTED_SCALE,
    };
  return {
    dim: DIM_FACTOR,
    glow: BASE_VISUAL.glow * DIM_FACTOR,
    lineOpacity: BASE_LINE_OPACITY,
    orbitOpacity: 0,
    ringOpacity: 0,
    scale: 1,
  };
}

function applyVisual(node: StarNode, visual: NodeVisual): void {
  node.visual = visual;
  node.mesh.material.color.copy(node.baseColor).multiplyScalar(visual.dim);
  node.mesh.material.emissive.copy(node.baseColor).multiplyScalar(visual.dim);
  node.mesh.material.emissiveIntensity = visual.glow;
  node.mesh.scale.setScalar(visual.scale);
  node.line.material.opacity = visual.lineOpacity;
  node.orbit.material.opacity = visual.orbitOpacity;
  node.ring.material.opacity = visual.ringOpacity;
  node.orbit.visible = visual.orbitOpacity > 0.01;
  node.ring.visible = visual.ringOpacity > 0.01;
}

function interpolateVisual(from: NodeVisual, to: NodeVisual, ratio: number): NodeVisual {
  return {
    dim: from.dim + (to.dim - from.dim) * ratio,
    glow: from.glow + (to.glow - from.glow) * ratio,
    lineOpacity: from.lineOpacity + (to.lineOpacity - from.lineOpacity) * ratio,
    orbitOpacity: from.orbitOpacity + (to.orbitOpacity - from.orbitOpacity) * ratio,
    ringOpacity: from.ringOpacity + (to.ringOpacity - from.ringOpacity) * ratio,
    scale: from.scale + (to.scale - from.scale) * ratio,
  };
}

function starColor(point: { count: number; correct: number }): string {
  if (point.count < 5) return "#9baec2";
  const ratio = point.correct / point.count;
  if (ratio < 0.6) return "#fb7185";
  if (ratio < 0.8) return "#f8bb62";
  return "#56d3ae";
}

function makeDecorative<T extends THREE.Object3D>(object: T): T {
  object.raycast = () => {};
  return object;
}

export function KnowledgeStarMap({
  topics,
  selectedTopic,
  onSelect,
  onFallback,
}: {
  topics: TopicProgress[];
  selectedTopic: string;
  onSelect: (topic: string) => void;
  onFallback: () => void;
}): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const selectedRef = useRef(selectedTopic);
  const zoomRef = useRef(zoom);
  const rotationRef = useRef(rotation);
  const select = useRef(onSelect);
  const fallback = useRef(onFallback);
  useEffect(() => {
    select.current = onSelect;
    fallback.current = onFallback;
  }, [onSelect, onFallback]);

  const pointsSignature = JSON.stringify(
    topics.slice(0, 20).map(({ topic, count, correct }) => ({ topic, count, correct })),
  );

  useEffect(() => {
    selectedRef.current = selectedTopic;
    zoomRef.current = zoom;
    rotationRef.current = rotation;
  }, [selectedTopic, zoom, rotation]);

  useEffect(() => {
    const container = host.current;
    if (!container || !window.WebGLRenderingContext) {
      fallback.current();
      return;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      fallback.current();
      return;
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
    camera.position.set(0, 1.2, CAMERA_DISTANCE / zoomRef.current);
    camera.lookAt(0, 0, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const root = new THREE.Group();
    scene.add(root);
    // 左上冷白主光塑造星球受光面，偏青背光只勾出水晶边光，右下保留暗面。
    scene.add(new THREE.HemisphereLight("#7f94c8", "#0a142c", 0.58));
    const keyLight = new THREE.DirectionalLight("#edf3ff", 2.15);
    keyLight.position.set(-4, 5, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight("#6ee7e0", 1.15);
    rimLight.position.set(4, -2, -4);
    scene.add(rimLight);

    const center = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.78, 2),
      new THREE.MeshStandardMaterial({
        color: "#6b55d8",
        emissive: "#2e256f",
        emissiveIntensity: 0.42,
        roughness: 0.28,
        metalness: 0.24,
        flatShading: true,
      }),
    );
    root.add(center);
    addRimHalo(center);

    const points = topics.slice(0, 20).map(({ topic, count, correct }) => ({
      topic,
      count,
      correct,
    }));
    const positions = points.map((_, index) => {
      const angle = index * 2.399963;
      const radius = 2.0 + Math.floor(index / 7) * 0.64;
      const vertical = Math.sin(index * 1.31) * 1.12;
      return new THREE.Vector3(Math.cos(angle) * radius, vertical, Math.sin(angle) * radius * 0.42);
    });
    const nodes: StarNode[] = [];
    const pickables: THREE.Mesh[] = [];
    points.forEach((point, index) => {
      const position = positions[index]!;
      const color = starColor(point);
      const radius = 0.16 + Math.min(0.16, point.count * 0.008);
      const baseColor = new THREE.Color(color);
      const visual = { ...BASE_VISUAL };
      const material = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone(),
        emissiveIntensity: visual.glow,
        roughness: 0.32,
        metalness: 0.12,
      });
      const nodeMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material);
      nodeMesh.position.copy(position);
      nodeMesh.userData.topic = point.topic;
      root.add(nodeMesh);
      pickables.push(nodeMesh);

      const connection = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        position.clone().multiplyScalar(0.83),
      ]);
      const line = new THREE.Line(
        connection,
        new THREE.LineBasicMaterial({
          color: "#8fb0e6",
          transparent: true,
          opacity: visual.lineOpacity,
        }),
      );
      root.add(line);

      const orbit = makeDecorative(
        new THREE.Mesh(
          new THREE.TorusGeometry(radius * 1.75, 0.008, 6, 48),
          new THREE.MeshBasicMaterial({
            color: "#b7e9ff",
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        ),
      );
      orbit.position.copy(position);
      orbit.rotation.set(Math.PI / 2.6, 0, Math.PI / 6);
      orbit.visible = false;
      root.add(orbit);

      const ring = makeDecorative(
        new THREE.Mesh(
          new THREE.TorusGeometry(radius * 2.15, 0.005, 6, 48),
          new THREE.MeshBasicMaterial({
            color: "#8fd8ff",
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        ),
      );
      ring.position.copy(position);
      ring.visible = false;
      root.add(ring);

      const starNode: StarNode = {
        topic: point.topic,
        mesh: nodeMesh,
        line,
        orbit,
        ring,
        baseColor,
        visual,
        from: { ...visual },
        to: { ...visual },
      };
      applyVisual(starNode, visual);
      nodes.push(starNode);
    });
    // 远星位置使用固定种子，避免每次挂载闪烁；降低对比与体积以突出主星体。
    const starPositions = new Float32Array(180 * 3);
    let seed = 20261226;
    for (let index = 0; index < starPositions.length; index++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      starPositions[index] = (seed / 4294967296 - 0.5) * 22;
    }
    const stars = new THREE.BufferGeometry();
    stars.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    scene.add(
      new THREE.Points(
        stars,
        new THREE.PointsMaterial({
          color: "#7d97bd",
          size: 0.018,
          transparent: true,
          opacity: 0.34,
        }),
      ),
    );

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const click = (event: PointerEvent): void => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const topic = raycaster.intersectObjects(pickables, false)[0]?.object.userData.topic;
      if (typeof topic === "string") select.current(topic);
    };
    renderer.domElement.addEventListener("click", click);

    let frame = 0;
    let stopped = false;
    let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let onScreen = true;
    let transitionStart: number | null = null;
    const isActive = (): boolean => !stopped && onScreen && !document.hidden;

    const finishTransition = (): void => {
      transitionStart = null;
      nodes.forEach((node) => {
        node.from = { ...node.to };
        applyVisual(node, node.to);
      });
    };

    const render = (time = transitionStart === null ? 0 : performance.now()): void => {
      if (transitionStart !== null) {
        const ratio = Math.min(1, (time - transitionStart) / TRANSITION_MS);
        nodes.forEach((node) => applyVisual(node, interpolateVisual(node.from, node.to, ratio)));
        if (ratio >= 1) finishTransition();
      }
      root.rotation.y = rotationRef.current + (reduced ? 0 : Math.sin(time * 0.00012) * IDLE_SWAY);
      renderer.render(scene, camera);
    };

    const animate = (time: number): void => {
      if (!isActive() || reduced) {
        frame = 0;
        if (!stopped && onScreen && !document.hidden) render();
        return;
      }
      render(time);
      frame = window.requestAnimationFrame(animate);
    };

    const syncLoop = (): void => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (isActive() && !reduced) frame = window.requestAnimationFrame(animate);
      else if (isActive()) render();
    };

    const visibility = (): void => syncLoop();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionChange = (event: MediaQueryListEvent): void => {
      reduced = event.matches;
      if (reduced) finishTransition();
      syncLoop();
    };
    const resize = new ResizeObserver(() => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      render();
    });
    const intersection = new IntersectionObserver((entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
      syncLoop();
    });
    resize.observe(container);
    intersection.observe(container);
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", motionChange);

    nodes.forEach((node) => {
      const visual = targetVisual(node.topic, selectedRef.current);
      node.to = visual;
      node.from = { ...visual };
      applyVisual(node, visual);
    });
    render();
    syncLoop();

    const handle: SceneHandle = {
      setSelection: (topic, immediate) => {
        nodes.forEach((node) => {
          const from = { ...node.visual };
          const to = targetVisual(node.topic, topic);
          node.from = immediate ? to : from;
          node.to = to;
          if (immediate) applyVisual(node, to);
        });
        if (immediate) {
          finishTransition();
          render();
        } else {
          transitionStart = performance.now();
          syncLoop();
        }
      },
      setView: (nextZoom, nextRotation) => {
        zoomRef.current = nextZoom;
        rotationRef.current = nextRotation;
        camera.position.z = CAMERA_DISTANCE / nextZoom;
        camera.updateProjectionMatrix();
        render();
      },
      dispose: () => {
        stopped = true;
        window.cancelAnimationFrame(frame);
        resize.disconnect();
        intersection.disconnect();
        document.removeEventListener("visibilitychange", visibility);
        motion.removeEventListener("change", motionChange);
        renderer.domElement.removeEventListener("click", click);
        scene.traverse((object) => {
          if (!(
            object instanceof THREE.Mesh ||
            object instanceof THREE.Points ||
            object instanceof THREE.Line
          ))
            return;
          object.geometry.dispose();
          const material = object.material;
          (Array.isArray(material) ? material : [material]).forEach((item) => item.dispose());
        });
        renderer.dispose();
        renderer.domElement.remove();
      },
    };
    sceneRef.current = handle;
    return () => {
      sceneRef.current = null;
      handle.dispose();
    };
    // The serialized signature contains every render-affecting star map property.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsSignature]);

  useEffect(() => {
    sceneRef.current?.setSelection(
      selectedTopic,
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  }, [selectedTopic, pointsSignature]);

  useEffect(() => {
    sceneRef.current?.setView(zoom, rotation);
  }, [zoom, rotation, pointsSignature]);

  return (
    <div
      className="star-map-shell relative h-[320px] w-full cursor-pointer sm:h-[400px]"
      data-testid="knowledge-star-map"
    >
      <div ref={host} className="absolute inset-0" aria-hidden="true" />
      <div className="star-map-controls absolute right-3 top-3 flex gap-2" aria-label="星图控制">
        <button
          type="button"
          className="min-h-11 min-w-11 rounded-full bg-white/90 text-slate-800"
          aria-label="缩小星图"
          onClick={() => setZoom((value) => Math.max(0.75, value - 0.15))}
        >
          −
        </button>
        <button
          type="button"
          className="min-h-11 min-w-11 rounded-full bg-white/90 text-slate-800"
          aria-label="放大星图"
          onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))}
        >
          +
        </button>
        <button
          type="button"
          className="min-h-11 rounded-full bg-white/90 px-3 text-sm text-slate-800"
          onClick={() => {
            setZoom(1);
            setRotation(0);
          }}
        >
          复位
        </button>
        <button
          type="button"
          className="min-h-11 rounded-full bg-white/90 px-3 text-sm text-slate-800"
          aria-label="旋转星图"
          onClick={() => setRotation((value) => value + Math.PI / 4)}
        >
          旋转
        </button>
      </div>
    </div>
  );
}

function addRimHalo(center: THREE.Mesh): void {
  const halo = makeDecorative(
    new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.805, 2),
      new THREE.MeshBasicMaterial({
        color: "#6ee7e0",
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    ),
  );
  center.add(halo);
}
