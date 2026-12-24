"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import type { TopicProgress } from "@/lib/server/practice-store";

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
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const select = useRef(onSelect);
  const fallback = useRef(onFallback);
  useEffect(() => {
    select.current = onSelect;
    fallback.current = onFallback;
  }, [onSelect, onFallback]);
  const points = topics
    .slice(0, 20)
    .map(({ topic, count, correct }) => ({ topic, count, correct }));
  const signature = JSON.stringify([points, selectedTopic, zoom, rotation]);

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
    camera.position.set(0, 1.2, 9.5 / zoom);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);
    const root = new THREE.Group();
    scene.add(root);
    scene.add(new THREE.HemisphereLight("#c9edff", "#23335d", 2));
    const keyLight = new THREE.PointLight("#b9c9ff", 28);
    keyLight.position.set(-4, 5, 5);
    scene.add(keyLight);
    const center = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.78, 2),
      new THREE.MeshStandardMaterial({
        color: "#a891ff",
        emissive: "#392d89",
        emissiveIntensity: 0.7,
        roughness: 0.36,
        metalness: 0.18,
      }),
    );
    root.add(center);
    const positions = points.map((_, index) => {
      const angle = index * 2.399963;
      const radius = 2.0 + Math.floor(index / 7) * 0.64;
      const vertical = Math.sin(index * 1.31) * 1.12;
      return new THREE.Vector3(Math.cos(angle) * radius, vertical, Math.sin(angle) * radius * 0.42);
    });
    const pickables: THREE.Mesh[] = [];
    points.forEach((point, index) => {
      const position = positions[index]!;
      const ratio = point.count ? point.correct / point.count : 0;
      const color =
        point.count < 5 ? "#9baec2" : ratio < 0.6 ? "#fb7185" : ratio < 0.8 ? "#f8bb62" : "#56d3ae";
      const radius = 0.16 + Math.min(0.16, point.count * 0.008);
      const material = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: point.topic === selectedTopic ? 0.92 : 0.28,
        roughness: 0.3,
        metalness: 0.12,
      });
      const node = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material);
      node.position.copy(position);
      node.userData.topic = point.topic;
      if (point.topic === selectedTopic) node.scale.setScalar(1.35);
      root.add(node);
      pickables.push(node);
      const connection = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        position.clone().multiplyScalar(0.83),
      ]);
      root.add(
        new THREE.Line(
          connection,
          new THREE.LineBasicMaterial({ color: "#7894ca", transparent: true, opacity: 0.48 }),
        ),
      );
    });
    const stars = new THREE.BufferGeometry();
    const starPositions = new Float32Array(180 * 3);
    for (let index = 0; index < starPositions.length; index++) {
      starPositions[index] = (Math.random() - 0.5) * 22;
    }
    stars.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    scene.add(
      new THREE.Points(
        stars,
        new THREE.PointsMaterial({
          color: "#cddcff",
          size: 0.025,
          transparent: true,
          opacity: 0.76,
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
    let visible = !document.hidden;
    let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stopped = false;
    const visibility = (): void => {
      visible = !document.hidden;
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (visible && !reduced) frame = window.requestAnimationFrame(animate);
    };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionChange = (event: MediaQueryListEvent): void => {
      reduced = event.matches;
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (visible && reduced) renderer.render(scene, camera);
      else if (visible) frame = window.requestAnimationFrame(animate);
    };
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
      root.rotation.y = rotation + Math.sin(time * 0.00012) * 0.035;
      renderer.render(scene, camera);
    };
    const resize = new ResizeObserver(() => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.render(scene, camera);
    });
    resize.observe(container);
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", motionChange);
    renderer.render(scene, camera);
    if (visible && !reduced) frame = window.requestAnimationFrame(animate);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      resize.disconnect();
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
    };
    // The serialized signature contains every render-affecting star map property.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (
    <div
      className="relative h-[320px] w-full cursor-pointer sm:h-[400px]"
      data-testid="knowledge-star-map"
    >
      <div ref={host} className="absolute inset-0" aria-hidden="true" />
      <div className="absolute right-3 top-3 flex gap-2" aria-label="星图控制">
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
