"use client";

import {
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  GraduationCap,
  RotateCcw,
  Target,
} from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import type { PrepStage, PrepTask } from "@/domain/preparation";
import type { AgentPlan } from "@/domain/agent-plan";
import type { Voyage3DProps } from "./voyage/voyage-3d";
import type { TopicProgress } from "@/lib/server/practice-store";
import {
  applyPlanPreview,
  buildVoyageStages,
  upcomingVoyageEvents,
  weakestTopic,
  type VoyageEventMarker,
  type VoyageStage,
} from "@/lib/voyage";
import styles from "./voyage/voyage.module.css";

function FlatWhale({ complete = false }: { complete?: boolean }): ReactElement {
  return (
    <g aria-hidden="true" transform="translate(-48 -85) scale(1.15)">
      <ellipse cx="42" cy="72" rx="24" ry="3" fill="#0f3b4a" opacity=".16" />
      <path d="M60 51Q69 37 76 40Q79 48 70 52Q79 59 73 65Q64 65 60 58" fill="#39bbd1" />
      <path
        d="M12 43C12 23 27 16 40 19C55 19 65 32 65 47C66 63 53 69 36 67C19 66 9 58 12 43Z"
        fill="#238ab8"
      />
      <path d="M17 48Q37 58 61 48Q61 64 38 64Q20 63 17 48" fill="#f6fdff" />
      <path
        d="M20 25L23 16L29 18L33 12L39 16L46 12L50 19L57 18L59 28Q39 20 20 25Z"
        fill="#f6fdff"
      />
      <path d="M28 23Q40 19 51 24" fill="none" stroke="#bfe3f0" strokeWidth="2.4" />
      <circle cx="22" cy="46" r="4" fill="#ffaeaa" opacity=".7" />
      <circle cx="55" cy="46" r="4" fill="#ffaeaa" opacity=".7" />
      {complete ? (
        <>
          <path
            d="M24 40Q28 35 32 40M45 40Q49 35 53 40"
            fill="none"
            stroke="#154964"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path d="M32 46Q39 55 46 46Z" fill="#154964" />
        </>
      ) : (
        <>
          <ellipse cx="28" cy="39" rx="3" ry="4" fill="#154964" />
          <ellipse cx="49" cy="39" rx="3" ry="4" fill="#154964" />
          <path
            d="M34 46Q39 51 44 46"
            fill="none"
            stroke="#154964"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      <path d="M20 52Q13 48 10 54Q13 60 23 58" fill="#238ab8" />
      <path d="M35 57L28 53L29 63L36 60L43 64L46 54L38 57" fill="#154964" />
      <circle cx="37" cy="58" r="2.6" fill="#f6fdff" />
    </g>
  );
}

type RerouteAction = "add" | "update" | "remove";

interface RerouteChange {
  key: string;
  action: RerouteAction;
  stageIndex: number;
  stageName: string;
  original?: { title: string; date: string; minutes: number };
  next?: { title: string; date: string; minutes: number };
  reason: string;
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const roundSvg = (value: number): number => Math.round(value * 10) / 10;

/**
 * D06: only real diffs between the saved tasks and applyPlanPreview's result are
 * drawn. Duplicated or unassigned proposal items leave no diff and no waypoint.
 */
function buildRerouteChanges(
  tasks: PrepTask[],
  previewTasks: PrepTask[],
  points: VoyageStage[],
  plan: AgentPlan | undefined,
  indices: number[],
): RerouteChange[] {
  if (!plan) return [];
  const originalById = new Map(tasks.map((task) => [task.id, task]));
  const previewById = new Map(previewTasks.map((task) => [task.id, task]));
  const stageByTask = new Map<string, number>();
  points.forEach((point, index) => {
    point.stageIds.forEach((stageId) => stageByTask.set(stageId, index));
  });
  const changes: RerouteChange[] = [];
  const seen = new Set<string>();
  for (const index of [...new Set(indices)].sort((left, right) => left - right)) {
    const item = plan.items[index];
    if (!item) continue;
    const original = item.taskId ? originalById.get(item.taskId) : undefined;
    const afterId = original ? original.id : `proposal-${plan.id}-${index}`;
    const after = previewById.get(afterId);
    let action: RerouteAction | null = null;
    let originalValue: RerouteChange["original"];
    let nextValue: RerouteChange["next"];
    if (original) {
      if (!after) {
        action = "remove";
        originalValue = { title: original.title, date: original.date, minutes: original.minutes };
      } else if (
        after.title !== original.title ||
        after.date !== original.date ||
        after.minutes !== original.minutes
      ) {
        action = "update";
        originalValue = { title: original.title, date: original.date, minutes: original.minutes };
        nextValue = { title: after.title, date: after.date, minutes: after.minutes };
      }
    } else if (after) {
      action = "add";
      nextValue = { title: after.title, date: after.date, minutes: after.minutes };
    }
    if (!action) continue;
    const stageIndex = stageByTask.get(after?.stageId ?? original?.stageId ?? "");
    if (stageIndex === undefined) continue;
    const key = `${action}-${afterId}-${index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    changes.push({
      key,
      action,
      stageIndex,
      stageName: points[stageIndex]!.stage.name,
      original: originalValue,
      next: nextValue,
      reason: item.reason ?? "",
    });
  }
  return changes;
}

function rerouteActionLabel(action: RerouteAction): string {
  return action === "remove" ? "移除" : action === "update" ? "调整" : "＋ 新增";
}

function rerouteValue(value: { title: string; date: string; minutes: number }): string {
  return `${value.title} · ${value.date || "日期待安排"} · ${value.minutes} 分钟`;
}

function rerouteLayout(
  count: number,
  narrow: boolean,
): { width: number; height: number; anchors: { x: number; y: number }[] } {
  if (narrow) {
    const width = 360;
    const single = count <= 1;
    const top = single ? 108 : 84;
    const row = 92;
    const height = single ? 216 : Math.max(250, top + (count - 1) * row + 78);
    return {
      width,
      height,
      anchors: Array.from({ length: count }, (_, index) => ({
        x: 96,
        y: top + index * row,
      })),
    };
  }
  const width = 960;
  const height = 340;
  return {
    width,
    height,
    anchors: Array.from({ length: count }, (_, index) => ({
      x: count === 1 ? width / 2 : 92 + (index * 776) / (count - 1),
      y: 166 + (index % 2 === 0 ? -36 : 36),
    })),
  };
}

function rerouteCurve(
  from: { x: number; y: number },
  to: { x: number; y: number },
  narrow: boolean,
): { cx: number; cy: number; curve: string; straight: string } {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let nx = -dy / length;
  let ny = dx / length;
  if (narrow ? nx < 0 : ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const cx = midX + nx * 30;
  const cy = midY + ny * 30;
  return {
    cx,
    cy,
    curve: `M ${roundSvg(from.x)} ${roundSvg(from.y)} Q ${roundSvg(cx)} ${roundSvg(cy)} ${roundSvg(to.x)} ${roundSvg(to.y)}`,
    straight: `M ${roundSvg(from.x)} ${roundSvg(from.y)} L ${roundSvg(to.x)} ${roundSvg(to.y)}`,
  };
}

/**
 * D06 reroute sea chart: dotted saved route (#506687) stays on the saved stage
 * anchors; only changed segments get a #6D4FD8 long-dashed detour offset 12–18px
 * that reconnects to the same anchors; affected islands grow an apricot flag.
 * The legend lives outside the SVG, details below stay readable immediately.
 */
function RerouteChart({
  points,
  changes,
  showChanges,
  saved,
  refreshTick,
}: {
  points: VoyageStage[];
  changes: RerouteChange[];
  showChanges: boolean;
  saved: boolean;
  refreshTick: number;
}): ReactElement {
  const narrow = useMediaQuery("(max-width: 767px)");
  const maskId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { anchors, width, height } = useMemo(
    () => rerouteLayout(points.length, narrow),
    [points.length, narrow],
  );
  const basePath = anchors
    .map((anchor, index) => `${index ? "L" : "M"} ${roundSvg(anchor.x)} ${roundSvg(anchor.y)}`)
    .join(" ");

  const affectedStages = useMemo(
    () => new Set(showChanges ? changes.map((change) => change.stageIndex) : []),
    [showChanges, changes],
  );
  const changedSegments = useMemo(() => {
    const segments: number[] = [];
    for (let index = 0; index < anchors.length - 1; index++) {
      if (affectedStages.has(index) || affectedStages.has(index + 1)) segments.push(index);
    }
    return segments;
  }, [anchors.length, affectedStages]);
  const curves = useMemo(
    () =>
      changedSegments.map((index) => ({
        index,
        ...rerouteCurve(anchors[index]!, anchors[index + 1]!, narrow),
      })),
    [changedSegments, anchors, narrow],
  );
  const changedPath = curves.map((curve) => curve.curve).join(" ");
  const solidPath = curves.map((curve) => curve.straight).join(" ");
  const revealPath = useMemo(() => {
    if (!curves.length) return "";
    const first = curves[0]!.index;
    let cursor = first;
    const start = anchors[first]!;
    let path = `M ${roundSvg(start.x)} ${roundSvg(start.y)}`;
    for (const curve of curves) {
      for (let gap = cursor; gap < curve.index; gap++) {
        const anchor = anchors[gap + 1]!;
        path += ` L ${roundSvg(anchor.x)} ${roundSvg(anchor.y)}`;
      }
      const end = anchors[curve.index + 1]!;
      path += ` Q ${roundSvg(curve.cx)} ${roundSvg(curve.cy)} ${roundSvg(end.x)} ${roundSvg(end.y)}`;
      cursor = curve.index + 1;
    }
    return path;
  }, [curves, anchors]);
  const solidRevealPath = useMemo(() => {
    if (!curves.length) return "";
    const first = curves[0]!.index;
    const last = curves[curves.length - 1]!.index;
    const start = anchors[first]!;
    let path = `M ${roundSvg(start.x)} ${roundSvg(start.y)}`;
    for (let index = first; index <= last; index++) {
      const anchor = anchors[index + 1]!;
      path += ` L ${roundSvg(anchor.x)} ${roundSvg(anchor.y)}`;
    }
    return path;
  }, [curves, anchors]);

  const floatSlots = useMemo(() => {
    const counts = new Map<number, number>();
    return (showChanges ? changes.filter((change) => change.action === "add") : []).map(
      (change) => {
        const slot = counts.get(change.stageIndex) ?? 0;
        counts.set(change.stageIndex, slot + 1);
        return { change, slot };
      },
    );
  }, [changes, showChanges]);
  const floatOffset = (slot: number): { dx: number; dy: number } =>
    narrow
      ? ([
          { dx: -48, dy: -18 },
          { dx: -48, dy: 24 },
          { dx: -8, dy: -54 },
        ][slot % 3] as { dx: number; dy: number })
      : ([
          { dx: 0, dy: -62 },
          { dx: -58, dy: -46 },
          { dx: 58, dy: -46 },
        ][slot % 3] as { dx: number; dy: number });

  const allComplete = points.length > 0 && points.every((item) => item.complete);
  return (
    <svg
      className={styles.rerouteSvg}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="航线调整改道海图"
      data-narrow={narrow}
    >
      <defs>
        <mask
          id={`${maskId}-base`}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width={width}
          height={height}
        >
          <path
            className={styles.rerouteMask}
            d={basePath}
            pathLength={1}
            fill="none"
            stroke="#ffffff"
            strokeWidth="18"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <g mask={`url(#${maskId}-base)`}>
        <path
          className={styles.rerouteBaseLine}
          d={basePath}
          fill="none"
          stroke="#506687"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeDasharray="0.1 8"
        />
      </g>
      {showChanges && changedPath ? (
        <g key={`reroute-route-${refreshTick}`}>
          {saved ? (
            <>
              <defs>
                <mask
                  id={`${maskId}-settle`}
                  maskUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={width}
                  height={height}
                >
                  <path
                    className={styles.rerouteMaskSettle}
                    d={solidRevealPath}
                    pathLength={1}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="18"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </mask>
              </defs>
              <g mask={`url(#${maskId}-settle)`}>
                <path
                  className={styles.rerouteSolidLine}
                  d={solidPath}
                  fill="none"
                  stroke="#6d4fd8"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </>
          ) : (
            <>
              <defs>
                <mask
                  id={`${maskId}-change`}
                  maskUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={width}
                  height={height}
                >
                  <path
                    className={styles.rerouteMaskChange}
                    d={revealPath}
                    pathLength={1}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="18"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </mask>
              </defs>
              <g mask={`url(#${maskId}-change)`}>
                <path
                  className={styles.rerouteChangeLine}
                  d={changedPath}
                  fill="none"
                  stroke="#6d4fd8"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeDasharray="18 11"
                />
              </g>
            </>
          )}
        </g>
      ) : null}
      {points.map((point, index) => {
        const anchor = anchors[index]!;
        const done = point.tasks.filter((task) => task.doneOn).length;
        return (
          <g
            key={point.stage.id}
            transform={`translate(${roundSvg(anchor.x)} ${roundSvg(anchor.y)})`}
            data-selected={point.selected}
          >
            {point.selected && (
              <ellipse
                className={styles.rerouteSelected}
                cy={narrow ? 2 : 4}
                rx={narrow ? 36 : 52}
                ry={narrow ? 19 : 27}
              />
            )}
            <ellipse
              cy={narrow ? 9 : 12}
              rx={narrow ? 30 : 46}
              ry={narrow ? 10 : 17}
              fill="#f8dea7"
              opacity="0.92"
            />
            <ellipse
              cy={narrow ? 2 : 4}
              rx={narrow ? 23 : 34}
              ry={narrow ? 11 : 15}
              fill={point.complete ? "#27957b" : "#45a98b"}
            />
            <circle
              cx={narrow ? -9 : -12}
              cy={narrow ? -1 : 1}
              r={narrow ? 7.5 : 10}
              fill="#267f69"
            />
            <circle
              cx={narrow ? 11 : 16}
              cy={narrow ? -5 : -6}
              r={narrow ? 8.5 : 11}
              fill="#4fb482"
            />
            {(point.current || (allComplete && index === points.length - 1)) && (
              <g transform={narrow ? "scale(0.78)" : undefined}>
                <FlatWhale complete={!point.current && allComplete} />
              </g>
            )}
            {narrow ? (
              <>
                <text x="48" y="3" fontSize="15" fontWeight="600" fill="#20364a" textAnchor="start">
                  {point.stage.name.slice(0, 6)}
                </text>
                <text x="48" y="21" fontSize="11.5" fill="#4f6b78" textAnchor="start">
                  {done}/{point.tasks.length} 项
                </text>
              </>
            ) : (
              <>
                <text y="56" fontSize="15" fontWeight="600" fill="#20364a" textAnchor="middle">
                  {point.stage.name.slice(0, 8)}
                </text>
                <text y="73" fontSize="11.5" fill="#4f6b78" textAnchor="middle">
                  {done}/{point.tasks.length} 项
                </text>
              </>
            )}
          </g>
        );
      })}
      {showChanges && changedPath ? (
        <g key={`reroute-marks-${refreshTick}`}>
          {[...affectedStages]
            .sort((left, right) => left - right)
            .map((stageIndex) => {
              const anchor = anchors[stageIndex];
              if (!anchor) return null;
              const flagX = narrow ? anchor.x + 20 : anchor.x + 36;
              const flagY = narrow ? anchor.y - 8 : anchor.y + 2;
              const point = points[stageIndex];
              return (
                <g
                  key={`reroute-flag-${stageIndex}-${refreshTick}`}
                  transform={`translate(${roundSvg(flagX)} ${roundSvg(flagY)})`}
                  data-flag-stage={point?.stage.name}
                >
                  <g className={styles.rerouteFlag}>
                    <path
                      d="M0 0V-26"
                      fill="none"
                      stroke="#8a6a3b"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M0 -26L21 -20L0 -12.5Z"
                      fill="#ffd2a6"
                      stroke="#f0a45e"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                  </g>
                </g>
              );
            })}
          {floatSlots.map(({ change, slot }) => {
            const anchor = anchors[change.stageIndex];
            if (!anchor) return null;
            const offset = floatOffset(slot);
            return (
              <g
                key={`reroute-float-${change.key}-${refreshTick}`}
                transform={`translate(${roundSvg(anchor.x + offset.dx)} ${roundSvg(anchor.y + offset.dy)})`}
              >
                <g className={styles.rerouteFloat}>
                  <ellipse cy="5" rx="19" ry="6.5" fill="#f8dea7" opacity="0.85" />
                  <ellipse
                    rx="16"
                    ry="6.5"
                    fill="#8fd8cf"
                    stroke="#3b8f83"
                    strokeWidth="1.3"
                    strokeDasharray="4 3"
                  />
                  <rect
                    x="-27"
                    y="-25"
                    width="54"
                    height="17"
                    rx="8.5"
                    fill="#ffffff"
                    fillOpacity="0.94"
                  />
                  <text
                    y="-12.5"
                    fontSize="11.5"
                    fontWeight="650"
                    fill="#4b32a8"
                    textAnchor="middle"
                  >
                    ＋ 新增
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      ) : null}
    </svg>
  );
}

export function PreparationVoyage({
  stages,
  tasks,
  topics,
  today,
  events = [],
  reviewDueCount = 0,
  proposal,
  goalId,
  selectedIndices,
  campus,
  title = "备考航线",
  view = "full",
  summary,
  hideHeading = false,
  saved = false,
  leaving = false,
  selectionTick = 0,
}: {
  stages: PrepStage[];
  tasks: PrepTask[];
  topics: TopicProgress[];
  today: string;
  events?: VoyageEventMarker[];
  reviewDueCount?: number;
  proposal?: AgentPlan;
  goalId?: string;
  selectedIndices?: number[];
  campus?: {
    schoolId?: string;
    schoolName?: string;
    notices: { id: string; title: string; publishedAt: string }[];
  };
  title?: string;
  view?: "home" | "full" | "preview" | "editor";
  summary?: ReactElement;
  hideHeading?: boolean;
  saved?: boolean;
  leaving?: boolean;
  selectionTick?: number;
}): ReactElement {
  const defaultStage =
    stages.find(
      (stage) =>
        tasks.some((task) => task.stageId === stage.id && !task.doneOn) &&
        (!stage.start || stage.start <= today) &&
        (!stage.end || today <= stage.end),
    )?.id ??
    stages.find((stage) => tasks.some((task) => task.stageId === stage.id && !task.doneOn))?.id ??
    stages[0]?.id ??
    "";
  const [selectedId, setSelectedId] = useState(defaultStage);
  const [after, setAfter] = useState(!!proposal);
  const [display3D, setDisplay3D] = useState(view === "home" || view === "full");
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [showMergedStages, setShowMergedStages] = useState(false);
  const [hoveredStageId, setHoveredStageId] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [progressEvent, setProgressEvent] = useState<"none" | "celebrate" | "advance">("none");
  const [progressFromIndex, setProgressFromIndex] = useState<number | undefined>(undefined);
  const progressRef = useRef<{
    goalId?: string;
    doneIds: Set<string>;
    currentIndex: number;
  } | null>(null);
  const [Voyage3DComponent, setVoyage3DComponent] = useState<
    ((props: Voyage3DProps) => ReactElement) | null
  >(null);
  useEffect(() => {
    if (view !== "home") return;
    const updateAssistant = (event: Event): void => {
      if (event instanceof CustomEvent && typeof event.detail?.open === "boolean")
        setAssistantOpen(event.detail.open);
    };
    window.addEventListener("study-assistant:panel", updateAssistant);
    return () => window.removeEventListener("study-assistant:panel", updateAssistant);
  }, [view]);
  const defaultIndices = useMemo(
    () => proposal?.items.map((_, index) => index) ?? [],
    [proposal?.items],
  );
  const indices = selectedIndices ?? defaultIndices;
  const previewTasks = useMemo(
    () => applyPlanPreview(tasks, stages, proposal, indices),
    [tasks, stages, proposal, indices],
  );
  const basePoints = useMemo(
    () => buildVoyageStages(stages, tasks, today, selectedId),
    [stages, tasks, today, selectedId],
  );
  const previewPoints = useMemo(
    () => buildVoyageStages(stages, previewTasks, today, selectedId),
    [stages, previewTasks, today, selectedId],
  );
  const points =
    view === "preview"
      ? saved
        ? previewPoints
        : basePoints
      : after && proposal && indices.length
        ? previewPoints
        : basePoints;
  const rerouteChanges = useMemo(
    () =>
      view === "preview" && proposal
        ? buildRerouteChanges(tasks, previewTasks, basePoints, proposal, indices)
        : [],
    [view, proposal, tasks, previewTasks, basePoints, indices],
  );
  const showReroute = saved || (after && indices.length > 0);
  const rerouteRef = useRef<HTMLDivElement | null>(null);
  const [reroutePaused, setReroutePaused] = useState(false);
  useEffect(() => {
    if (view !== "preview" || !proposal) return;
    const node = rerouteRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setReroutePaused(!entry.isIntersecting);
      },
      { threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [view, proposal]);
  useEffect(() => {
    if (view !== "home" || proposal || after) return;
    const doneIds = new Set(tasks.filter((task) => task.doneOn).map((task) => task.id));
    const currentIndex = points.findIndex((point) => point.current);
    const previous = progressRef.current;
    progressRef.current = { goalId, doneIds, currentIndex };
    if (!previous || previous.goalId !== goalId) return;
    const newlyDone = [...doneIds].some((id) => !previous.doneIds.has(id));
    const advanced = previous.currentIndex >= 0 && currentIndex > previous.currentIndex;
    if (!newlyDone && !advanced) return;
    setProgressEvent(advanced ? "advance" : "celebrate");
    if (advanced) setProgressFromIndex(previous.currentIndex);
    const timer = window.setTimeout(() => {
      setProgressEvent("none");
      setProgressFromIndex(undefined);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [tasks, points, goalId, view, proposal, after]);
  const needs3DScene = display3D && view !== "preview" && view !== "editor" && points.length > 0;
  useEffect(() => {
    if (!needs3DScene || Voyage3DComponent) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      active = false;
      setDisplay3D(false);
    }, 4000);
    void import("./voyage/voyage-3d")
      .then((module) => {
        if (active) setVoyage3DComponent(() => module.Voyage3D);
      })
      .catch(() => {
        if (active) setDisplay3D(false);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [needs3DScene, Voyage3DComponent]);
  const allComplete = points.length > 0 && points.every((point) => point.complete);
  const active =
    points.find((point) => point.selected) ?? points.find((point) => point.current) ?? points[0];
  const activeStageIds = active?.stageIds ?? [];
  const activeChildStage = stages.find((stage) =>
    activeStageIds.includes(selectedId) ? stage.id === selectedId : stage.id === activeStageIds[0],
  );
  const activeTasks =
    active && activeStageIds.length > 1 && activeChildStage
      ? active.tasks.filter((task) => task.stageId === activeChildStage.id)
      : (active?.tasks ?? []);
  const weak = weakestTopic(topics);
  const upcoming = upcomingVoyageEvents(events, today);
  const scenePoints = points.map((point) => {
    const proposed =
      !!proposal &&
      after &&
      indices.some((index) => {
        const item = proposal.items[index];
        if (!item) return false;
        const original = item.taskId ? tasks.find((task) => task.id === item.taskId) : undefined;
        return original
          ? point.stageIds.includes(original.stageId)
          : point.tasks.some((task) => task.id === `proposal-${proposal.id}-${index}`);
      });
    return {
      id: point.stage.id,
      name: point.stage.name,
      complete: point.complete,
      current: point.current,
      selected: point.selected,
      proposed,
      merged: point.stageIds.length > 1,
    };
  });
  const baseCount = tasks.filter((task) => !task.doneOn).length;
  const previewCount = previewTasks.filter((task) => !task.doneOn).length;
  const routeDescription =
    view === "preview" && proposal
      ? saved
        ? `调整已采用：原计划未完成任务 ${baseCount} 项，调整后 ${previewCount} 项`
        : `原计划未完成任务 ${baseCount} 项，所选调整后 ${previewCount} 项，${
            showReroute ? `${rerouteChanges.length} 项改道` : "当前显示已保存航线"
          }`
      : after && proposal && indices.length
        ? `原计划未完成任务 ${baseCount} 项，调整后 ${previewCount} 项`
        : `当前备考阶段 ${points.filter((point) => point.current).length ? active?.stage.name : "已完成"}`;

  return (
    <section
      className={
        view === "home"
          ? summary
            ? `${styles.home} ${styles.bay}`
            : styles.home
          : view === "preview"
            ? styles.preview
            : view === "editor"
              ? styles.editor
              : styles.full
      }
      aria-label={title}
    >
      {summary}
      <div className={styles.heading}>
        {!hideHeading && <h2 className={view === "home" ? "sr-only" : ""}>{title}</h2>}
        {view === "home" && points.length > 0 && (
          <details className={styles.campusPort}>
            <summary>
              <GraduationCap size={19} aria-hidden="true" />
              <span>{campus?.schoolName ?? "选择学校"}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className={styles.campusMenu}>
              {campus?.schoolName ? (
                <>
                  <strong>{campus.schoolName}</strong>
                  {campus.notices.length ? (
                    <ul>
                      {campus.notices.slice(0, 3).map((notice) => (
                        <li key={notice.id}>
                          <Link href="/campus">
                            <span>{notice.title}</span>
                            <small>{notice.publishedAt.slice(0, 10)}</small>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>暂无新通知</p>
                  )}
                </>
              ) : (
                <p>选择学校后，可以在港口查看本校通知。</p>
              )}
              <Link href="/campus">全部通知 →</Link>
              <Link href="/campus">{campus?.schoolName ? "更换学校" : "选择学校"} →</Link>
              <Link href="/me/schedule">课程安排 →</Link>
              <Link href="/learn">学习资料 →</Link>
            </div>
          </details>
        )}
        <div className={styles.toolbar}>
          {proposal && !saved && (
            <div className={styles.segment} role="group" aria-label="查看航线调整">
              <button type="button" aria-pressed={!after} onClick={() => setAfter(false)}>
                调整前
              </button>
              <button type="button" aria-pressed={after} onClick={() => setAfter(true)}>
                调整预览
              </button>
            </div>
          )}
          {proposal && saved && (
            <span className={styles.rerouteSavedChip} role="status">
              已采用
            </span>
          )}
          {view !== "preview" && view !== "editor" && (
            <div className={styles.segment} role="group" aria-label="航线显示方式">
              <button type="button" aria-pressed={display3D} onClick={() => setDisplay3D(true)}>
                立体
              </button>
              <button type="button" aria-pressed={!display3D} onClick={() => setDisplay3D(false)}>
                平面
              </button>
            </div>
          )}
          {view === "home" && goalId && (
            <Link className={styles.overviewLink} href={`/me/voyage?goal=${goalId}`}>
              全景 <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {points.length ? (
        <>
          {view === "preview" && proposal ? (
            <div
              ref={rerouteRef}
              className={styles.reroute}
              data-after={after && !saved}
              data-show-changes={showReroute}
              data-saved={saved}
              data-quick={selectionTick > 0}
              data-paused={reroutePaused}
              data-leaving={leaving}
            >
              <div className={styles.rerouteLegend} aria-label="改道图例">
                <span className={styles.rerouteLegendItem}>
                  <span className={styles.rerouteLegendDots} aria-hidden="true" />
                  已保存航线（圆点线）
                </span>
                {saved ? (
                  <span className={styles.rerouteLegendItem}>
                    <span className={styles.rerouteLegendSolid} aria-hidden="true" />
                    已采用航线（实线）
                  </span>
                ) : (
                  <span className={styles.rerouteLegendItem} data-muted={!showReroute}>
                    <span className={styles.rerouteLegendDash} aria-hidden="true" />
                    调整航段（长虚线，偏移 12–18px）
                  </span>
                )}
                <span className={styles.rerouteLegendItem} data-muted={!showReroute}>
                  <svg
                    className={styles.rerouteLegendFlag}
                    width="12"
                    height="14"
                    viewBox="0 0 12 14"
                    aria-hidden="true"
                  >
                    <path
                      d="M2 13V2"
                      fill="none"
                      stroke="#8a6a3b"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <path d="M2 2L10 4.4L2 7.6Z" fill="#ffd2a6" stroke="#f0a45e" strokeWidth="1" />
                  </svg>
                  有调整的岛（杏色小旗）
                </span>
              </div>
              <div className={styles.rerouteCanvas}>
                <RerouteChart
                  points={basePoints}
                  changes={rerouteChanges}
                  showChanges={showReroute}
                  saved={saved}
                  refreshTick={selectionTick}
                />
              </div>
              <div className={styles.rerouteDetails} aria-label="调整明细">
                <div className={styles.rerouteDetailsHead}>
                  <span>
                    {saved
                      ? "已采用 · 调整已写入计划"
                      : after
                        ? "待确认"
                        : "调整前 · 仅显示已保存航线"}
                  </span>
                  <span className={styles.rerouteDetailsNote}>
                    {saved
                      ? `${rerouteChanges.length} 项调整`
                      : after
                        ? `已选 ${indices.length} / ${proposal.items.length} 项${
                            rerouteChanges.length ? ` · ${rerouteChanges.length} 项会改道` : ""
                          }`
                        : `以下 ${rerouteChanges.length} 项为待确认调整`}
                  </span>
                </div>
                {rerouteChanges.length ? (
                  <ul className={styles.rerouteList} aria-label="调整项">
                    {rerouteChanges.map((change) => (
                      <li
                        key={`${change.key}-${selectionTick}`}
                        className={styles.rerouteRow}
                        data-action={change.action}
                      >
                        <div className={styles.rerouteRowHead}>
                          <span className={styles.rerouteAction}>
                            {rerouteActionLabel(change.action)}
                          </span>
                          <span className={styles.rerouteStage}>{change.stageName}</span>
                          {saved && <span className={styles.rerouteAdopted}>已采用</span>}
                        </div>
                        <p className={styles.rerouteValue}>
                          <span className={styles.rerouteLabel}>原值</span>
                          <span className={styles.rerouteOriginal}>
                            {change.original ? rerouteValue(change.original) : "无"}
                          </span>
                        </p>
                        <p className={styles.rerouteValue}>
                          <span className={styles.rerouteLabel}>建议</span>
                          <span className={styles.rerouteNext}>
                            {change.next ? rerouteValue(change.next) : "移除该任务"}
                          </span>
                        </p>
                        {change.reason && (
                          <p className={styles.rerouteReason}>理由：{change.reason}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.rerouteEmpty}>
                    {after || saved
                      ? "当前所选调整不会改变航线；未选择时保持已保存航线。"
                      : "切换到「调整预览」查看所选调整带来的改道。"}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className={styles.map} data-view={view}>
              <div className={styles.mapCanvas} aria-hidden={!display3D}>
                {needs3DScene && Voyage3DComponent ? (
                  <Voyage3DComponent
                    points={scenePoints}
                    preview={after && !!proposal && indices.length > 0}
                    selectedId={selectedId}
                    progressEvent={progressEvent}
                    progressFromIndex={progressFromIndex}
                    goalId={goalId}
                    campusSchoolId={view === "home" ? campus?.schoolId : undefined}
                    campusSchoolName={view === "home" ? campus?.schoolName : undefined}
                    assistantOpen={view === "home" && assistantOpen}
                    onSelect={setSelectedId}
                    onHover={setHoveredStageId}
                    onFallback={() => setDisplay3D(false)}
                  />
                ) : needs3DScene ? (
                  <div className={styles.loading} role="status" aria-label="正在载入备考航线" />
                ) : (
                  <svg
                    data-testid="voyage-flat-map"
                    viewBox="0 0 960 420"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <defs>
                      <linearGradient id="voyage-water" x2="0" y2="1">
                        <stop stopColor="#bcefeb" />
                        <stop offset="1" stopColor="#69c8d7" />
                      </linearGradient>
                    </defs>
                    <rect width="960" height="420" fill="url(#voyage-water)" />
                    <path d="M0 320 Q160 275 310 320 T620 302 T960 310 V420 H0Z" fill="#9be1dd" />
                    <path
                      d={points
                        .map((point, index) => {
                          const x =
                            points.length < 2 ? 480 : 170 + (index * 620) / (points.length - 1);
                          const y = index % 2 ? 250 : 157;
                          return `${index ? "L" : "M"} ${x} ${y}`;
                        })
                        .join(" ")}
                      fill="none"
                      stroke="#6944cf"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={after && proposal && indices.length ? "12 13" : undefined}
                    />
                    {points.map((point, index) => {
                      const x = points.length < 2 ? 480 : 170 + (index * 620) / (points.length - 1);
                      const y = index % 2 ? 250 : 157;
                      const radius = points.length === 1 ? 62 : 42;
                      return (
                        <g key={point.stage.id} transform={`translate(${x} ${y})`}>
                          <ellipse cy="25" rx={radius * 1.35} ry={radius * 0.52} fill="#f8dea7" />
                          <ellipse
                            cy="13"
                            rx={radius}
                            ry={radius * 0.48}
                            fill={point.complete ? "#27957b" : "#45a98b"}
                          />
                          <circle cx="-13" cy="2" r="13" fill="#267f69" />
                          <circle cx="18" cy="-8" r="15" fill="#4fb482" />
                          {(point.current || (allComplete && index === points.length - 1)) && (
                            <FlatWhale complete={!point.current && allComplete} />
                          )}
                          {scenePoints[index]!.proposed && (
                            <circle r={radius + 10} fill="none" stroke="#e79432" strokeWidth="6" />
                          )}
                          <text y={radius + 52} textAnchor="middle" fontSize="18" fill="#20364a">
                            {point.stage.name.slice(0, 8)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
              {display3D && hoveredStageId && (
                <p className={styles.hoverLabel} role="status">
                  {points.find((point) => point.stage.id === hoveredStageId)?.stage.name}
                </p>
              )}
              {display3D && assistantOpen && <span className={styles.whaleMarker}>本周</span>}
              <div className={styles.mapCopy}>
                {upcoming[0] && (
                  <Link className={styles.deadline} href={upcoming[0].href}>
                    <CalendarClock size={19} aria-hidden="true" />
                    <span>
                      <strong>最近截止</strong>
                      <small>
                        {upcoming[0].label} · {upcoming[0].date.slice(0, 10)}
                      </small>
                    </span>
                  </Link>
                )}
                {weak && goalId && (
                  <Link
                    className={styles.reef}
                    href={`/practice?${new URLSearchParams({ goal: goalId, topic: weak.topic })}`}
                  >
                    <Target size={19} aria-hidden="true" />
                    <span>
                      <strong>{weak.topic}</strong>
                      <small>
                        {weak.correct}/{weak.count} 题答对 · 开始专项
                      </small>
                    </span>
                  </Link>
                )}
                {reviewDueCount > 0 && (
                  <Link
                    className={styles.review}
                    href={`/practice?${new URLSearchParams({ ...(goalId ? { goal: goalId } : {}), due: "1" })}`}
                  >
                    <RotateCcw size={19} aria-hidden="true" />
                    <span>
                      <strong>{reviewDueCount} 道错题待复习</strong>
                      <small>开始复习 →</small>
                    </span>
                  </Link>
                )}
              </div>
            </div>
          )}
          <div className={styles.mobileMarkers} aria-label="学习与截止入口">
            {upcoming[0] && (
              <Link href={upcoming[0].href}>
                最近截止 · {upcoming[0].label} · {upcoming[0].date.slice(0, 10)}
              </Link>
            )}
            {weak && goalId && (
              <Link href={`/practice?${new URLSearchParams({ goal: goalId, topic: weak.topic })}`}>
                薄弱项 · {weak.topic}
              </Link>
            )}
            {reviewDueCount > 0 && (
              <Link
                href={`/practice?${new URLSearchParams({
                  ...(goalId ? { goal: goalId } : {}),
                  due: "1",
                })}`}
              >
                待复习 · {reviewDueCount}
              </Link>
            )}
          </div>
          {view !== "editor" && (
            <div className={styles.routeBody}>
              <p className="sr-only" role="status">
                {routeDescription}
              </p>
              <ol className={styles.stageList} aria-label="备考阶段">
                {points.map((point) => (
                  <li key={point.stage.id}>
                    <button
                      type="button"
                      aria-pressed={point.selected}
                      onFocus={() => setHoveredStageId(point.stage.id)}
                      onBlur={() => setHoveredStageId("")}
                      onClick={() => {
                        setSelectedId(
                          point.stageIds.includes(point.stage.id)
                            ? point.stage.id
                            : (point.stageIds[0] ?? point.stage.id),
                        );
                        setShowMergedStages(false);
                      }}
                    >
                      <span
                        className={
                          point.complete
                            ? styles.completeDot
                            : point.current
                              ? styles.currentDot
                              : styles.stageDot
                        }
                      />
                      <span className={styles.stageName}>{point.stage.name}</span>
                      <span className={styles.stageProgress}>
                        {point.tasks.filter((task) => task.doneOn).length}/{point.tasks.length}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {active && (
                <div className={styles.taskPanel}>
                  <div className={styles.taskHeading}>
                    <div>
                      <h3>
                        {activeStageIds.length > 1 && activeChildStage
                          ? `${active.stage.name} · ${activeChildStage.name}`
                          : active.stage.name}
                      </h3>
                      <span>
                        {activeTasks.filter((task) => task.doneOn).length}/{activeTasks.length}{" "}
                        项完成
                      </span>
                    </div>
                    {activeStageIds.length > 1 && (
                      <button
                        type="button"
                        aria-expanded={showMergedStages}
                        onClick={() => setShowMergedStages((value) => !value)}
                      >
                        {showMergedStages
                          ? "收起阶段"
                          : `展开${active.stage.name}（${activeStageIds.length}）`}
                      </button>
                    )}
                    {activeTasks.length > 2 && view === "home" && (
                      <button type="button" onClick={() => setShowAllTasks((value) => !value)}>
                        {showAllTasks ? "收起" : "查看全部"}
                      </button>
                    )}
                  </div>
                  {showMergedStages && activeStageIds.length > 1 && (
                    <ol className={styles.mergedStages} aria-label="合并的后续阶段">
                      {stages
                        .filter((stage) => activeStageIds.includes(stage.id))
                        .map((stage) => {
                          const stageTasks = active.tasks.filter(
                            (task) => task.stageId === stage.id,
                          );
                          return (
                            <li key={stage.id}>
                              <button
                                type="button"
                                aria-pressed={activeChildStage?.id === stage.id}
                                onClick={() => setSelectedId(stage.id)}
                              >
                                <span>{stage.name}</span>
                                <span>
                                  {stageTasks.filter((task) => task.doneOn).length}/
                                  {stageTasks.length}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                    </ol>
                  )}
                  {activeTasks.length ? (
                    <ul className={styles.tasks} aria-label="阶段任务">
                      {activeTasks
                        .slice(0, view === "home" && !showAllTasks ? 2 : undefined)
                        .map((task) => (
                          <li key={task.id} data-proposal={task.id.startsWith("proposal-")}>
                            <span className={task.doneOn ? styles.check : styles.taskDot}>
                              {task.doneOn ? "✓" : ""}
                            </span>
                            <span className={styles.taskTitle}>{task.title}</span>
                            <span className={styles.taskMeta}>
                              {task.date || "日期待安排"} · {task.minutes} 分钟
                            </span>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p className={styles.emptyTask}>这个阶段还没有安排任务。</p>
                  )}
                </div>
              )}
              {!!upcoming.length && (
                <ul className={styles.deadlineList}>
                  {upcoming.map((event) => (
                    <li key={`${event.date}-${event.label}`}>
                      <Link href={event.href}>
                        {event.label} · {event.date.slice(0, 10)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      ) : (
        <div className={styles.emptyVoyage}>
          <span aria-hidden="true">⚓</span>
          <p>先建立备考阶段，航线就会从这里出发。</p>
          {goalId && <Link href={`/me/preparation?goal=${goalId}&view=plan`}>制定学习计划 →</Link>}
        </div>
      )}
    </section>
  );
}
