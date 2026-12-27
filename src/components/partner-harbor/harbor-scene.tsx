"use client";

import { useEffect, useImperativeHandle, useRef, type ReactElement, type Ref } from "react";
import { createHarborStage, type HarborStage } from "./harbor-stage";
import type { HarborTarget } from "./harbor-targets";
import styles from "./partner-harbor.module.css";

// Loaded on demand by PartnerHarbor so Three.js stays out of the first paint and
// out of every page that never opens the harbour.

export interface HarborSceneHandle {
  highlight(target: HarborTarget | null): void;
  pulse(target: HarborTarget): void;
}

export interface HarborSceneProps {
  onReady: () => void;
  onFail: (reason: string) => void;
  onActivate: (target: HarborTarget) => void;
  onHover: (target: HarborTarget | null) => void;
  ref?: Ref<HarborSceneHandle>;
}

export function HarborScene({
  onReady,
  onFail,
  onActivate,
  onHover,
  ref,
}: HarborSceneProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HarborStage | null>(null);
  const latest = useRef({ onReady, onFail, onActivate, onHover });
  useEffect(() => {
    latest.current = { onReady, onFail, onActivate, onHover };
  });
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const stage = createHarborStage(host, {
      onReady: () => latest.current.onReady(),
      onFail: (reason) => latest.current.onFail(reason),
      onActivate: (target) => latest.current.onActivate(target),
      onHover: (target) => latest.current.onHover(target),
    });
    if (!stage) {
      latest.current.onFail("init-failed");
      return;
    }
    stageRef.current = stage;
    return () => {
      stageRef.current = null;
      stage.dispose();
    };
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      highlight: (target: HarborTarget | null): void => {
        stageRef.current?.setHighlight(target);
      },
      pulse: (target: HarborTarget): void => {
        stageRef.current?.pulse(target);
      },
    }),
    [],
  );
  return <div ref={hostRef} className={styles.stage} data-testid="harbor-canvas" />;
}
