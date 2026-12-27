"use client";

import { MessageCircle, Settings2, Shell } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
} from "react";
import { HarborBackdrop } from "./harbor-backdrop";
import { HarborFallback } from "./harbor-fallback";
import type { HarborSceneHandle, HarborSceneProps } from "./harbor-scene";
import {
  HARBOR_FALLBACK_REACHES,
  HARBOR_HOTSPOT_ORDER,
  HARBOR_MOTION,
  type HarborTarget,
} from "./harbor-targets";
import styles from "./partner-harbor.module.css";

export interface PartnerHarborProps {
  partnerName: string;
  onTalk: () => void;
  onSettings: () => void;
  onMemory: () => void;
}

type SceneState = "loading" | "ready" | "fallback";

const DEFAULT_NAME = "小鲸鱼";

function canUseWebGL(): boolean {
  if (typeof window === "undefined" || !("WebGLRenderingContext" in window)) return false;
  try {
    const probe = document.createElement("canvas");
    const context = probe.getContext("webgl2");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

// The probe runs once per page and is read through useSyncExternalStore, so the
// server snapshot (true) and the hydrated snapshot never disagree in render.
let webglSupport: boolean | null = null;
function detectWebGL(): boolean {
  webglSupport ??= canUseWebGL();
  return webglSupport;
}
function subscribeNothing(): () => void {
  return () => {};
}

const FAIL_MESSAGE: Record<string, string> = {
  "low-fps": "设备性能有限，已切换到更轻的手绘港湾",
  "context-lost": "三维画面已中断，已切换到更轻的手绘港湾",
  "load-failed": "三维港湾加载失败，已显示手绘港湾",
};
const FALLBACK_MESSAGE = "当前设备无法显示三维画面，已切换到手绘港湾";
const INIT_FAIL_MESSAGE = "三维港湾暂时无法显示，已切换到更轻的手绘港湾";

export function PartnerHarbor({
  partnerName,
  onTalk,
  onSettings,
  onMemory,
}: PartnerHarborProps): ReactElement {
  const trimmed = typeof partnerName === "string" ? partnerName.trim() : "";
  const name = trimmed || DEFAULT_NAME;
  const talkLabel = `和${name}聊聊`;

  const webgl = useSyncExternalStore(subscribeNothing, detectWebGL, () => true);
  const [sceneState, setSceneState] = useState<SceneState>("loading");
  const [failReason, setFailReason] = useState("init-failed");
  const [Scene, setScene] = useState<ComponentType<HarborSceneProps> | null>(null);
  const [hoveredObject, setHoveredObject] = useState<HarborTarget | null>(null);
  const [linkedControl, setLinkedControl] = useState<HarborTarget | null>(null);
  const [feedback, setFeedback] = useState<{ target: HarborTarget; token: number } | null>(null);

  // Without WebGL2 the SVG harbour is final; with it, the SVG only stands in while
  // the lazily imported scene chunk downloads.
  const state: SceneState = webgl ? sceneState : "fallback";
  const status =
    state === "loading"
      ? "正在准备三维学习港湾"
      : state === "ready"
        ? "三维学习港湾已就绪"
        : webgl
          ? (FAIL_MESSAGE[failReason] ?? INIT_FAIL_MESSAGE)
          : FALLBACK_MESSAGE;

  const sceneRef = useRef<HarborSceneHandle | null>(null);
  const buttons = useRef<Record<HarborTarget, HTMLButtonElement | null>>({
    talk: null,
    settings: null,
    memory: null,
  });
  const feedbackTimer = useRef<number | null>(null);
  const callbacks = useRef({ onTalk, onSettings, onMemory });
  useEffect(() => {
    callbacks.current = { onTalk, onSettings, onMemory };
  });
  useEffect(
    () => () => {
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
    },
    [],
  );

  // Load the WebGL scene only in the browser and only when WebGL2 can actually run.
  useEffect(() => {
    if (!webgl) return;
    let cancelled = false;
    import("./harbor-scene")
      .then((module) => {
        if (cancelled) return;
        setScene(() => module.HarborScene);
      })
      .catch(() => {
        if (cancelled) return;
        setFailReason("load-failed");
        setSceneState("fallback");
      });
    return () => {
      cancelled = true;
    };
  }, [webgl]);

  const highlight = linkedControl ?? hoveredObject;
  useEffect(() => {
    sceneRef.current?.highlight(highlight);
  }, [highlight]);

  const handleReady = useCallback((): void => {
    setSceneState("ready");
  }, []);

  const handleFail = useCallback((reason: string): void => {
    setScene(null);
    setFailReason(reason);
    setSceneState("fallback");
    setHoveredObject(null);
    setLinkedControl(null);
  }, []);

  const runCallback = useCallback((target: HarborTarget): void => {
    const current = callbacks.current;
    if (target === "talk") current.onTalk();
    else if (target === "settings") current.onSettings();
    else current.onMemory();
  }, []);

  const flashControl = useCallback((target: HarborTarget): void => {
    setFeedback((previous) => ({ target, token: (previous?.token ?? 0) + 1 }));
    if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimer.current = null;
    }, HARBOR_MOTION.feedbackMs);
  }, []);

  const activateFromButton = useCallback(
    (target: HarborTarget): void => {
      sceneRef.current?.pulse(target);
      flashControl(target);
      runCallback(target);
    },
    [flashControl, runCallback],
  );

  // Taps on the canvas and on the SVG hotspots hand keyboard focus to the
  // equivalent control first, so any dialog that restores focus on close returns
  // it to the button that owns this corner of the harbour. Touch browsers clear
  // focus on a non-focusable canvas right after pointerup, so we reclaim focus if
  // nothing else took it.
  const focusControl = useCallback((target: HarborTarget): void => {
    const button = buttons.current[target];
    if (!button) return;
    button.focus({ preventScroll: true });
    window.setTimeout(() => {
      const current = buttons.current[target];
      if (!current) return;
      if (document.activeElement === null || document.activeElement === document.body) {
        current.focus({ preventScroll: true });
      }
    }, 0);
  }, []);

  const activateFromScene = useCallback(
    (target: HarborTarget): void => {
      focusControl(target);
      flashControl(target);
      runCallback(target);
    },
    [flashControl, focusControl, runCallback],
  );

  const handleHover = useCallback((target: HarborTarget | null): void => {
    setHoveredObject(target);
  }, []);

  const feedbackState = (target: HarborTarget): string =>
    String(feedback?.target === target && feedback !== null);
  const linkedState = (target: HarborTarget): string =>
    String(hoveredObject === target || linkedControl === target);

  const link =
    (target: HarborTarget): (() => void) =>
    (): void =>
      setLinkedControl(target);
  const unlink =
    (target: HarborTarget): (() => void) =>
    (): void =>
      setLinkedControl((current) => (current === target ? null : current));

  return (
    <section
      className={styles.frame}
      data-testid="partner-harbor"
      data-scene-state={state}
      data-partner-name={name}
      aria-label={`${name}的学习港湾`}
    >
      <div className={styles.sea} data-testid="harbor-sea">
        <HarborBackdrop />

        {state !== "ready" ? (
          <div className={styles.art} data-testid="harbor-fallback">
            <HarborFallback partnerName={name} />
          </div>
        ) : null}

        {Scene && state !== "fallback" ? (
          <Scene
            ref={sceneRef}
            onReady={handleReady}
            onFail={handleFail}
            onActivate={activateFromScene}
            onHover={handleHover}
          />
        ) : null}

        {state !== "ready" ? (
          <div className={styles.hotspots} aria-hidden="true">
            {HARBOR_HOTSPOT_ORDER.map((target) => {
              const reach = HARBOR_FALLBACK_REACHES[target];
              return (
                <button
                  key={target}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  className={styles.hotspot}
                  data-harbor-hotspot={target}
                  style={{
                    left: `${reach.left * 100}%`,
                    top: `${reach.top * 100}%`,
                    width: `${reach.width * 100}%`,
                    height: `${reach.height * 100}%`,
                  }}
                  onClick={() => activateFromScene(target)}
                />
              );
            })}
          </div>
        ) : null}
      </div>

      <div className={styles.controls} role="group" aria-label="港湾操作">
        <button
          ref={(node) => {
            buttons.current.talk = node;
          }}
          type="button"
          className={`${styles.pill} ${styles.talkPill}`}
          data-harbor-control="talk"
          title={talkLabel}
          aria-label={talkLabel}
          onClick={() => activateFromButton("talk")}
          onPointerEnter={link("talk")}
          onPointerLeave={unlink("talk")}
          onFocus={link("talk")}
          onBlur={unlink("talk")}
          data-feedback={feedbackState("talk")}
          data-linked={linkedState("talk")}
        >
          <MessageCircle size={19} strokeWidth={1.85} aria-hidden="true" />
          <span className={styles.pillLabel}>聊一聊</span>
        </button>

        <button
          ref={(node) => {
            buttons.current.memory = node;
          }}
          type="button"
          className={`${styles.pill} ${styles.memoryPill}`}
          data-harbor-control="memory"
          title="记忆瓶，进入记忆海湾"
          onClick={() => activateFromButton("memory")}
          onPointerEnter={link("memory")}
          onPointerLeave={unlink("memory")}
          onFocus={link("memory")}
          onBlur={unlink("memory")}
          data-feedback={feedbackState("memory")}
          data-linked={linkedState("memory")}
        >
          <Shell size={19} strokeWidth={1.85} aria-hidden="true" />
          <span className={styles.pillLabel}>记忆瓶</span>
        </button>

        <button
          ref={(node) => {
            buttons.current.settings = node;
          }}
          type="button"
          className={`${styles.pill} ${styles.settingsPill}`}
          data-harbor-control="settings"
          title="小屋设置，调整伙伴名字与语气"
          onClick={() => activateFromButton("settings")}
          onPointerEnter={link("settings")}
          onPointerLeave={unlink("settings")}
          onFocus={link("settings")}
          onBlur={unlink("settings")}
          data-feedback={feedbackState("settings")}
          data-linked={linkedState("settings")}
        >
          <Settings2 size={19} strokeWidth={1.85} aria-hidden="true" />
          <span className={styles.pillLabel}>小屋设置</span>
        </button>
      </div>

      <p className={styles.srOnly} role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
