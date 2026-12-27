import * as THREE from "three";
import { updateVoyageFrameQuality, type VoyageFrameQuality } from "../../lib/voyage-performance";
import { ASTRA_PITCH } from "./harbor-astra";
import { createHarborModel, tau, type HarborModel } from "./harbor-model";
import { HARBOR_MOTION, type HarborTarget } from "./harbor-targets";

// One orthographic rig at 20 degrees pitch, one render loop. The painted sky and
// sea live in CSS behind the transparent canvas; every building, tree, wave glint
// and character is WebGL.

export type HarborFailReason = "init-failed" | "context-lost" | "low-fps";

export interface HarborStageOptions {
  onReady: () => void;
  onFail: (reason: HarborFailReason) => void;
  onActivate: (target: HarborTarget) => void;
  onHover: (target: HarborTarget | null) => void;
}

export interface HarborStage {
  setHighlight(target: HarborTarget | null): void;
  pulse(target: HarborTarget): void;
  dispose(): void;
}

const HALF_WIDTH = 5.35;
const PITCH = ASTRA_PITCH;
const CAMERA_TARGET_Y = 0;
const PULSE_STRENGTH: Record<HarborTarget, number> = {
  talk: 0.035,
  settings: 0.024,
  memory: 0.045,
};
const HOVER_LIFT = 0.02;

type ActionKind = "idle" | "gaze" | "focus-memory" | "nod" | "bubbles" | "glow" | "return";

interface Action {
  kind: Exclude<ActionKind, "idle">;
  started: number;
  duration: number;
}

function isTarget(value: unknown): value is HarborTarget {
  return value === "talk" || value === "settings" || value === "memory";
}

// cubic-bezier(.2, .75, .32, 1) from the Astra motion spec.
function easeMotion(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  const u = 1 - x;
  return 1 - u * u * (1 - 0.32 * x * x * x);
}

// Supersample the WebGL backing store and let the browser downsample to CSS
// size. The cap is an absolute backing-store budget, never multiplied on top of
// an existing ratio, so resolution never accumulates across reloads.
function pixelRatio(width: number, height: number, antialias: boolean): number {
  const native = window.devicePixelRatio || 1;
  // Never stack a supersampling multiplier on top of native MSAA: request one or
  // the other. With MSAA accepted, native CSS resolution is already 4x sampled;
  // without it, supersample the backing store up to the pixel budget.
  const desired = width < 480 ? 1.35 : 1.4;
  const maxPixels = width < 480 ? 220000 : 750000;
  const cap = Math.sqrt(maxPixels / Math.max(1, width * height));
  if (antialias) return Math.min(native, cap);
  return Math.min(Math.max(native, desired), cap);
}

// Recorded for the visual audit, not used to disable antialiasing: native MSAA
// is requested first on every device and the real attribute is reported below.
function rendererName(renderer: THREE.WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  } catch {
    return "";
  }
}

function disposeScene(scene: THREE.Scene): void {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      materials.add(material);
    }
  });
  for (const material of materials) {
    if ("map" in material && material.map instanceof THREE.Texture) textures.add(material.map);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

export function createHarborStage(
  host: HTMLElement,
  options: HarborStageOptions,
): HarborStage | null {
  const makeCanvas = (): HTMLCanvasElement => {
    const element = document.createElement("canvas");
    element.setAttribute("aria-hidden", "true");
    element.dataset.harborCanvas = "true";
    element.style.display = "block";
    element.style.width = "100%";
    element.style.height = "100%";
    element.style.touchAction = "manipulation";
    element.style.outline = "none";
    host.appendChild(element);
    return element;
  };
  const tryRenderer = (element: HTMLCanvasElement, aa: boolean): THREE.WebGLRenderer | null => {
    try {
      return new THREE.WebGLRenderer({
        canvas: element,
        alpha: true,
        antialias: aa,
        powerPreference: aa ? "high-performance" : "low-power",
      });
    } catch {
      return null;
    }
  };

  let canvas = makeCanvas();
  let renderer = tryRenderer(canvas, true);
  if (!renderer) {
    canvas.remove();
    canvas = makeCanvas();
    renderer = tryRenderer(canvas, false);
  }
  if (!renderer) {
    canvas.remove();
    return null;
  }
  // Native MSAA is requested first. On CPU rasterisers the measured frame cost
  // is ~56 ms with MSAA (~18 fps), so drop it and supersample instead; the
  // canvas must be replaced because WebGL context attributes are immutable.
  if (
    /swiftshader|llvmpipe|softpipe|software|basic render/i.test(rendererName(renderer)) &&
    renderer.getContext().getContextAttributes()?.antialias
  ) {
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    canvas = makeCanvas();
    const supersampled = tryRenderer(canvas, false);
    if (!supersampled) {
      canvas.remove();
      return null;
    }
    renderer = supersampled;
  }

  let disposed = false;
  let frameId = 0;
  let lastFrame = 0;
  let elapsedMs = 0;
  let visible = !document.hidden;
  let inView = true;
  let reduced = false;
  let hovered: HarborTarget | null = null;
  let highlighted: HarborTarget | null = null;
  let lastHighlight: HarborTarget | null = null;
  let action: Action | null = null;
  let quality: VoyageFrameQuality = { lowSince: null, degraded: false };
  let model: HarborModel;

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduced = motion.matches;

  const scene = new THREE.Scene();
  // Keep the horizontal world span fixed and derive the vertical span from the
  // 718/419 sea canvas, so the v3 composition never scales as a whole.
  const camera = new THREE.OrthographicCamera(-HALF_WIDTH, HALF_WIDTH, 1, -1, 0.1, 90);
  camera.position.set(0, CAMERA_TARGET_Y + 13 * Math.tan(PITCH), 13);
  camera.lookAt(0, CAMERA_TARGET_Y, 0);

  // The three directional lights and hemisphere rig from scene.js lines 12-19,
  // with the same colour temperature balance and no high-resolution shadow map.
  const hemisphere = new THREE.HemisphereLight("#fff5ec", "#94b6e8", 1.83);
  const sun = new THREE.DirectionalLight("#fff2d9", 2.35);
  sun.position.set(-900, 1460, 650);
  const rim = new THREE.DirectionalLight("#ffdfb1", 2.46);
  rim.position.set(-600, 700, -1100);
  const fill = new THREE.DirectionalLight("#87dfff", 0.85);
  fill.position.set(1100, 250, -400);
  scene.add(hemisphere, sun, rim, fill);

  try {
    model = createHarborModel();
    scene.add(model.root);
  } catch {
    renderer.dispose();
    canvas.remove();
    return null;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const pulseStart: Record<HarborTarget, number> = { talk: -1, settings: -1, memory: -1 };
  const lift: Record<HarborTarget, number> = { talk: 0, settings: 0, memory: 0 };
  const baseScale: Record<HarborTarget, number> = {
    talk: model.targets.talk.scale.x,
    settings: model.targets.settings.scale.x,
    memory: model.targets.memory.scale.x,
  };
  const finRest = model.flippers.map((fin) => fin.rotation.z);
  const whaleBaseY = model.whale.position.y;
  const bottleBaseY = model.bottle.position.y;
  const projection = new THREE.Vector3();
  const bubbleSource = new THREE.Vector3();

  const setAnchor = (target: HarborTarget, point: THREE.Vector3): void => {
    projection.copy(point).project(camera);
    const x = THREE.MathUtils.clamp((projection.x + 1) / 2, 0, 1);
    const y = THREE.MathUtils.clamp((1 - projection.y) / 2, 0, 1);
    if (target === "talk") host.dataset.harborAnchorTalk = `${x.toFixed(4)},${y.toFixed(4)}`;
    if (target === "settings")
      host.dataset.harborAnchorSettings = `${x.toFixed(4)},${y.toFixed(4)}`;
    if (target === "memory") host.dataset.harborAnchorMemory = `${x.toFixed(4)},${y.toFixed(4)}`;
  };

  const updateAnchors = (): void => {
    camera.updateMatrixWorld();
    model.root.updateMatrixWorld(true);
    setAnchor("talk", model.whale.position.clone());
    setAnchor("settings", model.settingsAnchor.getWorldPosition(new THREE.Vector3()));
    setAnchor("memory", model.bottle.position.clone());
    // Project the house's highest drawn vertex so the ~17% whitespace matches pixels.
    const vertex = new THREE.Vector3();
    let top = 1;
    let centerX = 0;
    model.house.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.harborPick === true) return;
      const attribute = child.geometry.getAttribute("position");
      for (let i = 0; i < attribute.count; i++) {
        vertex.fromBufferAttribute(attribute, i).applyMatrix4(child.matrixWorld).project(camera);
        const y = (1 - vertex.y) / 2;
        if (y < top) {
          top = y;
          centerX = (vertex.x + 1) / 2;
        }
      }
    });
    if (top < 1) {
      host.dataset.harborRoof = `${centerX.toFixed(4)},${top.toFixed(4)}`;
    }
  };

  const layout = (): void => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    const halfWidth = Math.max(HALF_WIDTH, (5.35 / (718 / 419)) * aspect);
    const halfHeight = halfWidth / aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    const hasAA = Boolean(renderer.getContext().getContextAttributes()?.antialias);
    renderer.setPixelRatio(quality.degraded ? 1 : pixelRatio(width, height, hasAA));
    renderer.setSize(width, height, false);
    const gl = renderer.getContext();
    host.dataset.harborPixelRatio = String(renderer.getPixelRatio());
    host.dataset.harborBuffer = `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`;
    host.dataset.harborAntialias = String(hasAA);
    host.dataset.harborAaMode = hasAA ? "msaa" : "supersample-1.4x";
    host.dataset.harborRenderer = rendererName(renderer);
    updateAnchors();
  };

  const startAction = (kind: Exclude<ActionKind, "idle">, duration: number): void => {
    if (reduced) return;
    action = { kind, started: elapsedMs, duration };
    host.dataset.harborAction = kind;
  };

  const setHighlight = (target: HarborTarget | null): void => {
    if (disposed) return;
    highlighted = target;
    if (!reduced && target !== lastHighlight) {
      // A click starts a nod/bubbles/glow gesture; moving keyboard focus to the
      // equivalent button must not cut that gesture short.
      const activating = action?.kind === "nod" || action?.kind === "bubbles";
      if (!activating) {
        if (target === "memory")
          startAction("focus-memory", HARBOR_MOTION.gazeMs + HARBOR_MOTION.turnMs);
        else if (target === "talk") startAction("gaze", HARBOR_MOTION.gazeMs);
        else if (target === "settings") startAction("glow", HARBOR_MOTION.feedbackMs);
        else startAction("return", HARBOR_MOTION.turnMs);
      }
    }
    lastHighlight = target;
    if (!active()) draw(0);
  };

  const pulse = (target: HarborTarget): void => {
    if (disposed || reduced) return;
    if (target === "talk") startAction("nod", HARBOR_MOTION.nodMs);
    else if (target === "memory") startAction("bubbles", HARBOR_MOTION.bubbleMs);
    else startAction("glow", HARBOR_MOTION.feedbackMs);
    pulseStart[target] = elapsedMs;
    if (!active()) draw(0);
  };

  const draw = (dtMs: number): void => {
    const seconds = elapsedMs / 1000;
    const whalePhase = (elapsedMs / HARBOR_MOTION.whaleFloatPeriodMs) * tau;
    const bottlePhase = (elapsedMs / HARBOR_MOTION.bottlePeriodMs) * tau;
    const tailPhase = (elapsedMs / HARBOR_MOTION.whaleTailPeriodMs) * tau;

    // Exclusive gesture slot: gaze (160ms), turn (6 deg / 320ms), nod (560ms),
    // bubbles (620ms) or a soft window glow (160ms). At most one plays at a time.
    let gaze = 0;
    let turn = 0;
    let nod = 0;
    let bubbleProgress = -1;
    let bottleGlow = 0;
    let windowGlow = highlighted === "settings" ? 0.18 : 0;
    if (action) {
      const since = elapsedMs - action.started;
      const raw = THREE.MathUtils.clamp(since / action.duration, 0, 1);
      const t = easeMotion(raw);
      switch (action.kind) {
        case "gaze":
          gaze = 0;
          break;
        case "focus-memory":
          if (since < HARBOR_MOTION.gazeMs) {
            gaze = easeMotion(since / HARBOR_MOTION.gazeMs);
          } else {
            gaze = 1;
            turn = easeMotion((since - HARBOR_MOTION.gazeMs) / HARBOR_MOTION.turnMs);
          }
          break;
        case "nod":
          nod = Math.sin(Math.PI * raw);
          gaze = highlighted === "memory" ? 1 : 0;
          turn = gaze;
          break;
        case "bubbles":
          bubbleProgress = raw;
          bottleGlow = Math.sin(Math.PI * raw) * 0.85;
          gaze = 1;
          turn = easeMotion(Math.min(1, since / HARBOR_MOTION.turnMs));
          break;
        case "glow":
          windowGlow = Math.sin(Math.PI * raw) * 0.7;
          break;
        case "return":
          gaze = 1 - t;
          turn = 1 - t;
          break;
      }
      if (raw >= 1) {
        action = null;
        host.dataset.harborAction = "idle";
      }
    }
    if (!action && highlighted === "memory") {
      gaze = 1;
      turn = 1;
    }

    // Whale: four second breathing (<= 1% of the sea canvas), soft tail and flippers.
    const breath = reduced ? 0 : Math.sin(whalePhase);
    model.whale.position.y = whaleBaseY + HARBOR_MOTION.whaleFloatAmplitudeWorld * breath;
    model.whale.rotation.y =
      model.baseRotation.y + turn * HARBOR_MOTION.turnRadians + 0.014 * breath;
    model.whale.rotation.x =
      model.baseRotation.x + (reduced ? 0 : 0.014 * Math.sin(whalePhase + 0.55));
    model.whale.rotation.z =
      model.baseRotation.z + (reduced ? 0 : 0.016 * Math.sin(whalePhase * 0.5 + 0.35));
    model.head.rotation.x = nod * 0.14;
    model.head.rotation.y = -gaze * 0.03;
    model.tail.rotation.z =
      model.tailBaseZ + (reduced ? 0 : 0.18 * Math.sin(tailPhase) + 0.04 * breath);
    for (const [index, fin] of model.flippers.entries()) {
      const rest = finRest[index] ?? 0;
      fin.rotation.z = reduced
        ? rest
        : rest * (1 + 0.14 * Math.sin(seconds * tau * 0.5 + index * 2.1));
    }
    const blinkTime = seconds % 5.8;
    const blink = reduced ? 1 : 1 - 0.94 * Math.max(0, 1 - Math.abs(blinkTime - 5.5) / 0.11);
    for (const eye of model.eyes) eye.scale.y = blink;
    for (const [index, eye] of model.eyes.entries()) {
      const rest = model.eyeRest[index];
      eye.position.set(
        (rest?.x ?? 0) + gaze * 2.4,
        (rest?.y ?? 0) - gaze * 0.5,
        (rest?.z ?? 0) + gaze * 0.7,
      );
    }

    // Bottle: six second drift with +/- 2 degree sway, waterline, shadow and bubbles in sync.
    const swing = reduced ? 0 : Math.cos(bottlePhase);
    const sway = reduced ? 0 : Math.sin(bottlePhase + 0.9);
    model.bottle.position.y = bottleBaseY + HARBOR_MOTION.bottleFloatAmplitudeWorld * swing;
    model.bottle.rotation.z = HARBOR_MOTION.bottleTilt + HARBOR_MOTION.bottleSwayRadians * sway;
    model.bottle.rotation.x = reduced ? 0 : 0.02 * Math.sin(bottlePhase * 0.5 + 0.3);

    model.boat.position.y =
      model.boatBaseY + (reduced ? 0 : 0.02 * Math.sin(seconds * tau * 0.19 + 0.6));
    model.boat.rotation.z = reduced ? 0 : 0.035 * Math.sin(seconds * tau * 0.19 + 1.4);
    model.foamMaterial.opacity = quality.degraded
      ? 0.6
      : 0.93 + 0.05 * Math.sin((elapsedMs / 3600) * tau);

    for (const ripple of model.rings) {
      const phase =
        ripple.owner === "whale" ? whalePhase : ripple.owner === "bottle" ? bottlePhase : seconds;
      const scale = reduced ? 1 : 1 + ripple.depth * Math.sin(phase - 0.9 + ripple.offset);
      // Each owner's foam ribbons are one mesh; the waterline breathes radially
      // around the object centre without touching its own transform.
      ripple.mesh.scale.set(scale, 1, scale);
    }
    // Dynamic tight contact shadows follow the floating bottle and breathing whale.
    const bottleSwing = reduced ? 0 : swing;
    model.bottleShadow.mesh.position.x = model.bottle.position.x;
    model.bottleShadow.mesh.position.z = model.bottle.position.z;
    model.bottleShadow.mesh.scale.set(1.05 + 0.05 * bottleSwing, 0.62 + 0.03 * bottleSwing, 1);
    model.bottleShadow.material.opacity = 0.27 - 0.03 * bottleSwing;
    model.whaleShadow.material.opacity = reduced ? 0.32 : 0.3 + 0.035 * breath;
    model.root.updateMatrixWorld(true);
    bubbleSource.copy(model.bottle.localToWorld(new THREE.Vector3(0, 0.98, 0.02)));
    model.bottleGlow.mesh.position.copy(bubbleSource).add(new THREE.Vector3(0, 0.06, 0.08));
    model.bottleGlow.material.opacity = bottleGlow;

    const mobile = host.clientWidth < 480;
    const bubbleCount = mobile ? 2 : 3;
    for (const [index, bubble] of model.bubbles.entries()) {
      if (bubbleProgress < 0 || quality.degraded || reduced || index >= bubbleCount) {
        bubble.mesh.visible = false;
        continue;
      }
      const duration = Math.max(1, HARBOR_MOTION.bubbleMs - bubble.delayMs);
      const local = (bubbleProgress * HARBOR_MOTION.bubbleMs - bubble.delayMs) / duration;
      if (local <= 0 || local >= 1) {
        bubble.mesh.visible = false;
        continue;
      }
      bubble.mesh.visible = true;
      bubble.mesh.position.set(
        bubbleSource.x + bubble.driftX * local,
        bubbleSource.y + 0.95 * local,
        bubbleSource.z + 0.08 * local,
      );
      bubble.mesh.scale.setScalar(bubble.size * (0.72 + 0.38 * local));
      bubble.material.opacity = 0.9 * Math.sin(Math.PI * local);
    }
    model.windowGlow.material.opacity = windowGlow;

    // Hover lift and the 180 ms tap pulse share one scale channel.
    const settle = 1 - Math.exp(-dtMs / 90);
    for (const target of ["talk", "settings", "memory"] as const) {
      const wanted = !reduced && (hovered === target || highlighted === target) ? 1 : 0;
      lift[target] = reduced ? 0 : lift[target] + (wanted - lift[target]) * settle;
      let pulse = 0;
      const started = pulseStart[target];
      if (started >= 0 && !reduced) {
        const progress = (elapsedMs - started) / HARBOR_MOTION.pulseMs;
        if (progress >= 1) pulseStart[target] = -1;
        else pulse = Math.sin(Math.PI * Math.max(0, progress));
      }
      const scale =
        baseScale[target] * (1 + HOVER_LIFT * lift[target] + PULSE_STRENGTH[target] * pulse);
      model.targets[target].scale.setScalar(scale);
    }

    renderer.render(scene, camera);
    host.dataset.harborCalls = String(renderer.info.render.calls);
    host.dataset.harborTriangles = String(renderer.info.render.triangles);
    host.dataset.harborBubbles = String(
      model.bubbles.filter((bubble) => bubble.mesh.visible).length,
    );
  };

  const stopFrame = (): void => {
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    lastFrame = 0;
  };

  const active = (): boolean => !disposed && visible && inView && !reduced;

  const tick = (time: number): void => {
    frameId = 0;
    if (!active()) return;
    let step = 16;
    if (lastFrame) {
      const raw = Math.max(1, time - lastFrame);
      const verdict = updateVoyageFrameQuality(quality, time, 1000 / raw);
      quality = verdict.state;
      if (verdict.action === "reduce-resolution") {
        renderer.setPixelRatio(1);
        layout();
        host.dataset.harborQuality = "reduced";
      } else if (verdict.action === "fallback") {
        stopFrame();
        options.onFail("low-fps");
        return;
      }
      step = Math.min(50, Math.max(0, raw));
      elapsedMs += step;
    }
    lastFrame = time;
    draw(step);
    frameId = window.requestAnimationFrame(tick);
  };

  const schedule = (): void => {
    stopFrame();
    const running = active();
    if (disposed) host.dataset.animationState = "disposed";
    else if (running) host.dataset.animationState = "running";
    else if (visible && inView) host.dataset.animationState = "static";
    else host.dataset.animationState = "paused";
    if (running) frameId = window.requestAnimationFrame(tick);
    else if (!disposed && visible && inView) draw(0);
  };

  // Pointer hit-testing uses the same camera and projection as the rendered frame.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const resolveTarget = (clientX: number, clientY: number): HarborTarget | null => {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    pointer.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((clientY - bounds.top) / bounds.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(model.picks, false)[0];
    const target: unknown = hit?.object.userData.harborTarget;
    return isTarget(target) ? target : null;
  };

  let press: { id: number; x: number; y: number } | null = null;
  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (press) return;
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const target = resolveTarget(event.clientX, event.clientY);
    canvas.style.cursor = target ? "pointer" : "default";
    if (target !== hovered) {
      hovered = target;
      options.onHover(target);
      if (!active()) draw(0);
    }
  };
  const onPointerUp = (event: PointerEvent): void => {
    const origin = press;
    press = null;
    if (!origin || origin.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 12) return;
    const target = resolveTarget(event.clientX, event.clientY);
    if (!target) return;
    pulse(target);
    options.onActivate(target);
  };
  const onPointerCancel = (): void => {
    press = null;
  };
  const onPointerLeave = (): void => {
    press = null;
    canvas.style.cursor = "default";
    if (hovered !== null) {
      hovered = null;
      options.onHover(null);
      if (!active()) draw(0);
    }
  };
  const onWebglLost = (event: Event): void => {
    event.preventDefault();
    stopFrame();
    options.onFail("context-lost");
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("webglcontextlost", onWebglLost);

  const onVisibility = (): void => {
    visible = !document.hidden;
    schedule();
  };
  const onMotion = (): void => {
    reduced = motion.matches;
    if (reduced) {
      action = null;
      host.dataset.harborAction = "idle";
      for (const target of ["talk", "settings", "memory"] as const) pulseStart[target] = -1;
    }
    schedule();
  };
  document.addEventListener("visibilitychange", onVisibility);
  motion.addEventListener("change", onMotion);

  const intersection = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      inView = entry ? entry.isIntersecting : true;
      schedule();
    },
    { threshold: 0.01 },
  );
  intersection.observe(host);
  const resizeObserver = new ResizeObserver(() => {
    layout();
    if (!active()) draw(0);
  });
  resizeObserver.observe(host);

  layout();
  host.dataset.harborQuality = "full";
  host.dataset.harborReducedMotion = String(reduced);
  host.dataset.harborPitch = "20.45deg";
  host.dataset.harborHorizon = "34%";
  host.dataset.harborAction = "idle";
  const whaleFraction =
    (HARBOR_MOTION.whaleFloatAmplitudeWorld * Math.cos(PITCH)) / (2 * (HALF_WIDTH / (718 / 419)));
  host.dataset.harborMotion =
    `whale:${HARBOR_MOTION.whaleFloatPeriodMs}ms:${(whaleFraction * 100).toFixed(2)}%;` +
    `bottle:${HARBOR_MOTION.bottlePeriodMs}ms:±${((HARBOR_MOTION.bottleSwayRadians * 180) / Math.PI).toFixed(0)}°;` +
    `gaze:${HARBOR_MOTION.gazeMs}ms;` +
    `turn:${((HARBOR_MOTION.turnRadians * 180) / Math.PI).toFixed(0)}°/${HARBOR_MOTION.turnMs}ms;` +
    `nod:${HARBOR_MOTION.nodMs}ms;` +
    `bubbles:${HARBOR_MOTION.bubbleMs}ms;` +
    `pulse:${HARBOR_MOTION.pulseMs}ms;` +
    `feedback:${HARBOR_MOTION.feedbackMs}ms`;
  host.dataset.animationState = "running";
  draw(16);
  schedule();
  host.dataset.rendered = "true";
  options.onReady();

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    stopFrame();
    resizeObserver.disconnect();
    intersection.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    motion.removeEventListener("change", onMotion);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("webglcontextlost", onWebglLost);
    host.dataset.animationState = "disposed";
    host.dataset.rendered = "false";
    disposeScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };

  return { pulse, setHighlight, dispose };
}
