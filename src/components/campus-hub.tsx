"use client";
import { CalendarInput } from "./calendar-input";
import { WhaleEmptyState } from "./whale-empty-state";
import { FilterSheet } from "./filter-sheet";
import { scheduleGroup } from "@/lib/schedule";
import { createClientId } from "@/lib/client-id";
import { FilePicker } from "./file-picker";
import { ScheduleExamCard } from "@/components/schedule-exam-card";
import { BrowsePosition } from "@/components/browse-back";
import { notifyScheduleChanged } from "@/components/schedule-refresh";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import {
  campusScheduleNodes,
  sortSchedule,
  scheduleDate,
  scheduleOverdue,
  SCHEDULE_GROUPS,
  type ScheduleNode,
} from "@/lib/schedule";
import { CampusSchoolRequest } from "@/components/campus-school-request";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bookmark,
  CalendarDays,
  GraduationCap,
  List,
  Plus,
  Bell,
  Check,
  Pencil,
  Trash2,
  Upload,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import noticeStyles from "./campus-notices.module.css";
import scheduleStyles from "./campus-schedule.module.css";
import type { ReactElement, FormEvent } from "react";
import {
  CAMPUS_KINDS,
  type CampusEvent,
  type CampusState,
  type CampusNotice,
} from "@/domain/campus";
import {
  CAMPUS_SCHOOLS,
  CAMPUS_PROVINCES,
  CAMPUS_DIRECTORY_INFO,
  ALL_CAMPUS_SOURCES,
  searchCampusSchools,
  hasCampusNoticeSource,
} from "@/domain/campus-schools";
import {
  campusConflicts,
  campusReminderKey,
  campusReminders,
  type CampusDraft,
} from "@/lib/campus";
import { countdownLabel as examCountdownLabel } from "@/lib/goal-schedule";
function countdownLabel(value: string, now: number): string {
  return !value
    ? "时间待定"
    : examCountdownLabel(
        value.length > 10 && !/[Z+]/u.test(value) ? `${value}:00+08:00` : value,
        now,
      );
}

/** D12: generic isometric campus illustration; roof tone only reflects existing sspu identity. */
function CampusIslandIllustration({ isSspu }: { isSspu: boolean }): ReactElement {
  const roof = isSspu ? "#377A92" : "#B77954";
  return (
    <svg
      viewBox="0 0 172 102"
      width="172"
      height="102"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M16 22c4-5 11-5 15 0 4-6 13-5 16 1z" fill="#fff" opacity="0.9" />
      <path d="M126 16c4-5 11-5 15 0 4-6 12-5 15 1z" fill="#fff" opacity="0.85" />
      <path d="M0 78q43-8 86 0t86 0v24H0z" fill="#D9F5F2" />
      <path d="M86 42 162 68 86 94 10 68z" fill="#9CD9BA" />
      <path d="M10 68 86 94 86 100 10 74z" fill="#5F9F90" />
      <path d="M86 94 162 68 162 74 86 100z" fill="#5F9F90" />
      <path d="M70 84 92 92 84 98 62 90z" fill="#B77954" />
      <path d="M52 56 70 62 70 76 52 70z" fill="#F0DFBC" />
      <path d="M52 56 61 52 79 58 70 62z" fill={roof} />
      <path d="M70 62 79 58 79 72 70 76z" fill="#E2CDA6" />
      <path d="M70 47 92 54 92 74 70 67z" fill="#F0DFBC" />
      <path d="M70 47 81 42 103 49 92 54z" fill={roof} />
      <path d="M92 54 103 49 103 69 92 74z" fill="#E2CDA6" />
      <path d="M103 54 121 60 121 74 103 68z" fill="#F0DFBC" />
      <path d="M103 54 112 50 130 56 121 60z" fill={roof} />
      <path d="M121 60 130 56 130 70 121 74z" fill="#E2CDA6" />
      <g fill="#6FA8C9">
        <rect x="56" y="61" width="3" height="5" rx="0.5" />
        <rect x="62" y="63" width="3" height="5" rx="0.5" />
        <rect x="75" y="54" width="3" height="6" rx="0.5" />
        <rect x="82" y="56" width="3" height="6" rx="0.5" />
        <rect x="75" y="64" width="3" height="6" rx="0.5" />
        <rect x="82" y="66" width="3" height="6" rx="0.5" />
        <rect x="108" y="59" width="3" height="5" rx="0.5" />
        <rect x="114" y="61" width="3" height="5" rx="0.5" />
      </g>
      <path d="M29 66v9" stroke="#8E6A4F" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="29" cy="62" r="7" fill="#5F9F90" />
      <circle cx="33" cy="64" r="4" fill="#9CD9BA" />
      <path d="M138 70v9" stroke="#8E6A4F" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="138" cy="66" r="7" fill="#5F9F90" />
      <circle cx="142" cy="68" r="4" fill="#9CD9BA" />
    </svg>
  );
}

const fieldClass =
  "min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm hover:bg-muted disabled:opacity-50";
function blankEvent(): CampusEvent {
  return {
    id: createClientId(),
    title: "",
    kind: "作业",
    course: "",
    semester: "",
    start: "",
    end: "",
    location: "",
    note: "",
    sourceUrl: "",
    sourceId: "",
    sourceDigest: "",
    resourceIds: [],
    done: false,
    reminderHours: 24,
  };
}

export function CampusHub({
  initialState,
  sourceNotices = [],
  initialNotices,
  initialNow,
  initialProposal = "",
  initialEditor,
  resources = [],
  examNodes = [],
  mode = "notices",
  initialNoticeId,
  initialGoal = "",
  initialGroup = "",
  initialPending = false,
  initialEditMissing = false,
}: {
  sourceNotices?: CampusNotice[];
  resources?: Array<{ id: string; title: string; subject: string }>;
  initialProposal?: string;
  initialEditor?: CampusEvent;
  initialNow: number;
  initialState: CampusState;
  initialNotices: CampusNotice[];
  examNodes?: ScheduleNode[];
  mode?: "notices" | "schedule";
  initialNoticeId?: string;
  initialGoal?: string;
  initialGroup?: string;
  initialPending?: boolean;
  initialEditMissing?: boolean;
}): ReactElement {
  const router = useRouter();
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [state, setState] = useState(initialState),
    [notices, setNotices] = useState(initialNotices);
  const [previousInitial, setPreviousInitial] = useState(initialState);
  if (previousInitial !== initialState) {
    setPreviousInitial(initialState);
    if (initialState.revision >= state.revision) {
      setState(initialState);
      setNotices(initialNotices);
    }
  }
  const tab = mode;
  const [preferences, setPreferences] = useState(state.preferences),
    [isSettingsOpen, setIsSettingsOpen] = useState(
      !state.preferences.schoolId && mode === "notices",
    );
  const [editor, setEditor] = useState<CampusEvent | null>(initialEditor || null),
    [isImportOpen, setIsImportOpen] = useState(!!initialProposal && !initialEditor);
  const [editorSession, setEditorSession] = useState(0);
  function openEditor(event: CampusEvent): void {
    setEditorSession((value) => value + 1);
    setEditor(event);
  }
  const [text, setText] = useState(initialProposal),
    [url, setUrl] = useState(""),
    [referenceDate, setReferenceDate] = useState("");
  const [drafts, setDrafts] = useState<
    Array<{ event: CampusEvent; selected: boolean; warning: string }>
  >([]);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lastFailure = useRef("");
  useEffect(() => {
    if (message !== "已保存") return;
    const timer = setTimeout(() => setMessage(""), 2500);
    return () => clearTimeout(timer);
  }, [message]);
  const [schoolQuery, setSchoolQuery] = useState("");
  const [schoolPickerOpen, setSchoolPickerOpen] = useState(false);
  const [schoolProvince, setSchoolProvince] = useState("");
  const schoolResults = searchCampusSchools(
    schoolQuery,
    schoolProvince,
    schoolQuery.trim() ? 500 : 40,
  );
  const selectedSchool = CAMPUS_SCHOOLS.find((item) => item.id === preferences.schoolId);
  const schoolOptions = [...schoolResults.schools];
  if (selectedSchool && !schoolOptions.some((item) => item.id === selectedSchool.id))
    schoolOptions.unshift(selectedSchool);
  const [refreshError, setRefreshError] = useState<string | null>(null),
    [updatedAt, setUpdatedAt] = useState(""),
    [refreshing, setRefreshing] = useState(false);
  async function refreshNotices(): Promise<void> {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const response = await fetch("/api/campus?refreshSources=1", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "暂时无法更新");
      if (result.state) setState(result.state);
      if (Array.isArray(result.notices)) setNotices(result.notices);
      setUpdatedAt(typeof result.updatedAt === "string" ? result.updatedAt : "");
      setRefreshError(typeof result.refreshError === "string" ? result.refreshError : null);
    } catch {
      setRefreshError("暂时无法更新，已保留上次缓存。");
    } finally {
      setRefreshing(false);
    }
  }
  const [category, setCategory] = useState(""),
    [unread, setUnread] = useState(false),
    [favoritesOnly, setFavoritesOnly] = useState(false),
    [course, setCourse] = useState("");
  const [group, setGroup] = useState(
      SCHEDULE_GROUPS.some((item) => item === initialGroup) ? initialGroup : "",
    ),
    [showCompleted, setShowCompleted] = useState(false),
    [pendingOpen, setPendingOpen] = useState(initialPending);
  const [previousGroup, setPreviousGroup] = useState(initialGroup);
  if (previousGroup !== initialGroup) {
    setPreviousGroup(initialGroup);
    setGroup(SCHEDULE_GROUPS.some((item) => item === initialGroup) ? initialGroup : "");
  }
  const [day, setDay] = useState(new Date(initialNow + 8 * 3600000).toISOString().slice(0, 10));
  const [opened, setOpened] = useState<string | null>(initialNoticeId || null),
    [month, setMonth] = useState(
      new Date(initialNow).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" }).slice(0, 7),
    );
  const [view, setView] = useState<"list" | "month">("list");
  const [justSwitchedSchool, setJustSwitchedSchool] = useState(false);
  const [justCompletedId, setJustCompletedId] = useState("");
  const [monthDirection, setMonthDirection] = useState<"" | "prev" | "next">("");
  const switchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dayFrame = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (switchTimer.current) clearTimeout(switchTimer.current);
      if (checkTimer.current) clearTimeout(checkTimer.current);
      if (flipTimer.current) clearTimeout(flipTimer.current);
      if (dayFrame.current !== null) cancelAnimationFrame(dayFrame.current);
    },
    [],
  );
  function selectDay(date: string): void {
    if (dayFrame.current !== null) cancelAnimationFrame(dayFrame.current);
    dayFrame.current = requestAnimationFrame(() => {
      dayFrame.current = null;
      setDay(date);
    });
  }
  function changeMonth(delta: -1 | 1): void {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + delta);
    const value = date.toISOString().slice(0, 7);
    setMonthDirection(delta < 0 ? "prev" : "next");
    if (flipTimer.current) clearTimeout(flipTimer.current);
    flipTimer.current = setTimeout(() => setMonthDirection(""), 180);
    setMonth(value);
    selectDay(`${value}-01`);
  }
  const clearDirty = useUnsavedChanges(isImportOpen && (!!text || drafts.length > 0), true);
  const contextKey = JSON.stringify([initialEditor?.id, initialProposal, initialNoticeId]);
  const [previousContext, setPreviousContext] = useState(contextKey);
  if (previousContext !== contextKey) {
    setPreviousContext(contextKey);
    setEditor(initialEditor || null);
    setText(initialProposal);
    setIsImportOpen(!!initialProposal && !initialEditor);
    setDrafts([]);
    if (initialNoticeId) setOpened(initialNoticeId);
  }
  async function mutate(
    command: Record<string, unknown>,
    expectedRevision = state.revision,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    lastFailure.current = "";
    try {
      const response = await fetch("/api/campus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...command, expectedRevision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "保存失败。");
      setState(result.state);
      setNotices(result.notices);
      if (command.action === "preferences" && result.state?.preferences?.schoolId) {
        const preferredSchoolId = result.state.preferences.schoolId as string;
        if (preferredSchoolId !== state.preferences.schoolId) {
          setJustSwitchedSchool(true);
          if (switchTimer.current) clearTimeout(switchTimer.current);
          switchTimer.current = setTimeout(() => setJustSwitchedSchool(false), 240);
        }
      }
      if (command.action === "save" && Array.isArray(command.events)) {
        const completed = command.events.find(
          (item) =>
            typeof item === "object" &&
            item !== null &&
            "done" in item &&
            item.done === true &&
            "id" in item &&
            typeof item.id === "string",
        );
        if (completed && typeof completed === "object" && "id" in completed) {
          setJustCompletedId(String(completed.id));
          if (checkTimer.current) clearTimeout(checkTimer.current);
          checkTimer.current = setTimeout(() => setJustCompletedId(""), 180);
        }
      }
      setMessage("已保存");
      notifyScheduleChanged();
      router.refresh();
      return true;
    } catch (error) {
      lastFailure.current = error instanceof Error ? error.message : "保存失败，请重试。";
      setMessage(lastFailure.current);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function preview(items: CampusDraft[], source?: CampusNotice): void {
    setDrafts(
      items.map((draft, index) => ({
        event: {
          ...blankEvent(),
          title: draft.title,
          course: draft.course || "",
          location: draft.location || "",
          kind: draft.kind,
          start: draft.start,
          end: draft.end,
          note: draft.quote,
          sourceId: source?.id || "",
          sourceUrl: source?.url || url,
          sourceDigest: source?.digest || "",
          sourceNodeKey: source ? `${draft.kind}:${index}` : undefined,
        },
        selected: true,
        warning: draft.warning,
      })),
    );
    setIsImportOpen(true);
  }
  async function importNotice(file?: File): Promise<void> {
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      if (file) {
        form.set("file", file);
        form.set("referenceDate", referenceDate);
      }
      const response = await fetch("/api/campus/import", {
        method: "POST",
        ...(file
          ? { body: form }
          : {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text, url, referenceDate }),
            }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      preview(result.drafts);
      if (result.partial) setMessage("部分内容未能读取，请逐项核对。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取失败，输入已保留。");
    } finally {
      setBusy(false);
    }
  }
  async function startMaterialReview(notice: CampusNotice): Promise<void> {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/campus/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notice.id, digest: notice.digest }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      router.push(
        `/tasks/${result.taskId}?returnTo=${encodeURIComponent(mode === "notices" ? `/campus?notice=${notice.id}` : "/me/schedule")}`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "暂时无法建立自查任务。");
    } finally {
      setBusy(false);
    }
  }
  const safeEvents = state.events.map((event) => {
    const source = [...sourceNotices, ...notices].find((notice) => notice.id === event.sourceId);
    return event.sourceId && (!source || source.withdrawn || source.digest !== event.sourceDigest)
      ? { ...event, start: "", end: "" }
      : event;
  });
  const conflicts = campusConflicts(safeEvents),
    reminders = campusReminders(safeEvents, now).filter(
      (event) => !state.reminderReads.includes(campusReminderKey(event)),
    );
  const school = CAMPUS_SCHOOLS.find((item) => item.id === state.preferences.schoolId);
  const schoolSources = ALL_CAMPUS_SOURCES.filter((source) => source.schoolId === school?.id);
  const visibleNotices = notices.filter(
    (notice) =>
      (!category || notice.category === category) &&
      (!favoritesOnly || state.favorites.includes(notice.id)) &&
      (!unread || state.reads[notice.id] !== notice.digest),
  );
  const nodes = sortSchedule([...campusScheduleNodes(safeEvents), ...examNodes])
    .filter((node) => !initialGoal || node.goalIds.includes(initialGoal))
    .filter((node) => !course || node.event?.course === course)
    .filter((node) => !group || node.group === group)
    .filter((node) => showCompleted || !node.done);
  const dated = nodes.filter((node) => scheduleDate(node.value));
  const pendingNodes = nodes.filter((node) => !scheduleDate(node.value));
  const renderNode = (node: ScheduleNode): ReactElement =>
    node.event ? renderEvent(node.event) : <ScheduleExamCard key={node.id} node={node} now={now} />;
  const renderEvent = (event: CampusEvent): ReactElement => {
    const timeLabel = event.start
      ? event.start.replace("T", " ").slice(5, 16)
      : event.end
        ? `截止 ${event.end.replace("T", " ").slice(5, 16)}`
        : "时间待定";
    return (
      <article
        data-schedule-group={scheduleGroup(event.kind)}
        id={`event-${event.id}`}
        key={event.id}
        aria-label={event.title}
        className={scheduleStyles.eventCard}
      >
        <span className={scheduleStyles.eventTime}>{timeLabel}</span>
        <span className={scheduleStyles.eventLine} aria-hidden="true" />
        <div className={scheduleStyles.eventBody}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-primary">
                {event.kind}
                {event.course ? ` · ${event.course}` : ""}
                {event.semester ? ` · ${event.semester}` : ""}
              </p>
              <h3
                className={`mt-2 break-words font-semibold ${event.done ? "text-muted-foreground line-through" : ""}`}
              >
                {event.title}
              </h3>
            </div>
            <span className={scheduleStyles.eventStatus}>
              {event.done
                ? "已完成"
                : scheduleOverdue(
                      event.kind === "考试" ? event.start : event.end || event.start,
                      now,
                    )
                  ? "已到期 · 待完成"
                  : countdownLabel(
                      event.kind === "考试" ? event.start : event.end || event.start,
                      now,
                    )}
            </span>
          </div>
          {event.sourceId &&
            [...sourceNotices, ...notices].some(
              (notice) =>
                notice.id === event.sourceId &&
                (notice.withdrawn || notice.digest !== event.sourceDigest),
            ) && (
              <p className="mt-3 text-sm text-amber-700">
                通知已更新，请核对安排。你的编辑已保留。
              </p>
            )}
          {(event.start || event.end || event.location) && (
            <p className="mt-3 text-sm text-muted-foreground">
              {event.start.replace("T", " ") || (event.end ? "" : "时间待定")}
              {event.end
                ? `${event.kind === "考试" ? " — " : "截止："}${event.end.replace("T", " ")}`
                : ""}
              {event.location ? ` · ${event.location}` : ""}
            </p>
          )}
          {conflicts.some((pair) => pair.includes(event.id)) && (
            <p className="mt-2 text-sm text-amber-700">与另一场考试时间重叠</p>
          )}
          {event.sourceId &&
            [...sourceNotices, ...notices].some(
              (notice) => notice.id === event.sourceId && notice.digest !== event.sourceDigest,
            ) && <p className="mt-2 text-sm text-amber-700">原通知有更新，请核对日程。</p>}
          {event.note && (
            <details className="mt-2 text-sm">
              <summary>备注与来源</summary>
              <p className="mt-2 whitespace-pre-wrap">{event.note}</p>
              {event.sourceUrl && (
                <a
                  href={event.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  查看原通知
                </a>
              )}
            </details>
          )}
          {event.resourceIds?.map((id) => (
            <Link
              key={id}
              href={`/learn/${id}?returnTo=${encodeURIComponent(`/me/schedule?edit=${event.id}`)}`}
              className="mt-2 block text-sm text-primary underline"
            >
              学习资料：{resources.find((resource) => resource.id === id)?.title || "查看关联资料"}
            </Link>
          ))}
          {event.sourceId &&
            [...sourceNotices, ...notices]
              .filter(
                (notice) =>
                  notice.id === event.sourceId &&
                  !notice.withdrawn &&
                  /(?:提交|上传|报送|提供)[^。\n]{0,60}(?:申请表|证明|报告|附件|材料)/u.test(
                    notice.text,
                  ),
              )
              .map((notice) => (
                <button
                  key={notice.id}
                  className={`${buttonClass} mt-3`}
                  disabled={busy}
                  onClick={() => void startMaterialReview(notice)}
                >
                  检查申请材料
                </button>
              ))}
          <div className={`${scheduleStyles.eventActions} mt-4 flex flex-wrap gap-2`}>
            <button
              disabled={busy}
              className={buttonClass}
              onClick={() =>
                void mutate({
                  action: "save",
                  events: [
                    {
                      ...(state.events.find((item) => item.id === event.id) || event),
                      done: !event.done,
                    },
                  ],
                })
              }
            >
              <Check
                className={`size-4 ${justCompletedId === event.id ? scheduleStyles.checkDraw : ""}`}
              />
              {event.done ? "恢复待办" : "完成"}
            </button>
            <button
              className={buttonClass}
              onClick={() => openEditor(state.events.find((item) => item.id === event.id) || event)}
            >
              <Pencil className="size-4" />
              编辑
            </button>
            <button
              disabled={busy}
              className={buttonClass}
              onClick={() => {
                if (window.confirm(`删除“${event.title}”？`))
                  void mutate({ action: "delete", id: event.id });
              }}
            >
              <Trash2 className="size-4" />
              删除
            </button>
          </div>
        </div>
      </article>
    );
  };
  return (
    <section
      className={`${mode === "notices" ? noticeStyles.notices : scheduleStyles.schedule} space-y-6`}
      aria-label={mode === "notices" ? "校园通知" : "我的日程"}
    >
      <BrowsePosition identity={`campus-${mode}`} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className={`${mode === "notices" ? noticeStyles.title : scheduleStyles.title} mt-2`}>
            <GraduationCap aria-hidden="true" />
            {mode === "schedule" ? "我的日程" : school?.name || "校园通知"}
          </h1>
          <p
            className={`${mode === "notices" ? noticeStyles.subtitle : scheduleStyles.subtitle} mt-2`}
          >
            {mode === "schedule" ? "考试、学习与作业，一目了然。" : "查看本校通知，收藏重要安排。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "schedule" ? (
            <>
              <button
                className={scheduleStyles.secondaryButton}
                onClick={() => openEditor(blankEvent())}
              >
                <Plus className="size-4" aria-hidden="true" />
                添加日程
              </button>
              <button
                className={scheduleStyles.secondaryButton}
                onClick={() => setIsImportOpen(!isImportOpen)}
              >
                <Upload className="size-4" aria-hidden="true" />
                导入通知
              </button>
            </>
          ) : (
            <>
              <button
                className={noticeStyles.secondaryButton}
                aria-expanded={isSettingsOpen}
                onClick={() => {
                  const nextOpen = !isSettingsOpen;
                  setIsSettingsOpen(nextOpen);
                  if (nextOpen) {
                    setSchoolQuery(school?.name ?? "");
                    setSchoolPickerOpen(false);
                  }
                }}
              >
                {school ? "切换学校 / 修改关注" : "选择我的学校"}
              </button>
              <Link href="/me/schedule" className={noticeStyles.secondaryButton}>
                查看我的日程 →
              </Link>
            </>
          )}
        </div>
      </div>
      {mode === "notices" && school && (
        <section aria-label="学校信息与通知入口" className={`${noticeStyles.profileBanner}`}>
          <div className={noticeStyles.profileBody}>
            <div className={noticeStyles.profileTop}>
              <div>
                <h2 className={noticeStyles.profileHeading}>学校档案</h2>
                <p className={noticeStyles.profileMeta}>
                  {school.province} · {school.city || "城市信息：名录未列"} · {school.level} ·
                  教育部学校代码 {school.code}
                </p>
              </div>
              <a
                href={school.url || CAMPUS_DIRECTORY_INFO.source}
                target="_blank"
                rel="noreferrer"
                className={noticeStyles.profileLink}
              >
                {school.url ? "学校官网 ↗" : "教育部学校名录 ↗"}
              </a>
            </div>
            <div className={noticeStyles.profileBottom}>
              <p className={noticeStyles.noticeCount}>
                学校通知
                <span className={noticeStyles.countBadge}>{notices.length} 条</span>
                {updatedAt && (
                  <span className={noticeStyles.updatedAt}>更新于 {updatedAt.slice(0, 10)}</span>
                )}
                <button
                  type="button"
                  className={noticeStyles.refreshButton}
                  disabled={refreshing}
                  onClick={() => void refreshNotices()}
                  aria-label={`更新${school.name}通知`}
                >
                  {refreshing ? "更新中…" : "更新通知"}
                </button>
              </p>
              <div className={noticeStyles.sourceLinks}>
                {schoolSources.map((source) => (
                  <a
                    key={source.id}
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className={noticeStyles.sourceLink}
                  >
                    {source.department}通知 ↗
                  </a>
                ))}
                {!schoolSources.length && (
                  <a
                    href={`https://www.bing.com/search?q=${encodeURIComponent(`${school.name} 教务处 通知`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className={noticeStyles.sourceLink}
                  >
                    查找学校通知 ↗
                  </a>
                )}
              </div>
            </div>
          </div>
          <div
            key={school.id}
            className={`${noticeStyles.illustration} ${justSwitchedSchool ? noticeStyles.illustrationEnter : ""}`}
          >
            <CampusIslandIllustration isSspu={school.id === "sspu"} />
          </div>
        </section>
      )}
      {initialEditMissing && (
        <p role="status" className="rounded-xl bg-muted p-4 text-sm">
          这条安排已删除或不属于当前账号，可在下方查看自己的日程。
        </p>
      )}
      {initialGoal && (
        <p className="text-sm text-muted-foreground">
          正在查看此目标的相关安排。
          <Link className="ml-2 text-primary underline" href="/me/schedule">
            全部安排
          </Link>
        </p>
      )}
      <p role="status" className="text-sm text-primary">
        {busy && <LoaderCircle className="mr-2 inline size-4 animate-spin" />}
        {message}
      </p>
      {isSettingsOpen && (
        <form
          id="campus-school-settings"
          className={`${noticeStyles.formPanel} grid gap-4 sm:grid-cols-2`}
          onSubmit={(event) => {
            event.preventDefault();
            void mutate({ action: "preferences", preferences }).then((ok) => {
              if (ok) setIsSettingsOpen(false);
            });
          }}
        >
          <label className="text-sm">
            学校所在地区
            <select
              className={fieldClass}
              value={schoolProvince}
              onChange={(event) => setSchoolProvince(event.target.value)}
            >
              <option value="">全国</option>
              {CAMPUS_PROVINCES.map((province) => (
                <option key={province}>{province}</option>
              ))}
            </select>
          </label>
          <div className="relative text-sm">
            <label htmlFor="campus-school-search">学校</label>
            <input
              id="campus-school-search"
              role="combobox"
              aria-label="搜索或选择学校"
              aria-autocomplete="list"
              aria-controls="campus-school-options"
              aria-expanded={schoolPickerOpen}
              className={`${fieldClass} mt-1`}
              value={schoolQuery}
              onFocus={() => setSchoolPickerOpen(true)}
              onChange={(event) => {
                setSchoolQuery(event.target.value);
                setSchoolPickerOpen(true);
                setPreferences({ ...preferences, schoolId: "" });
              }}
              placeholder="输入学校名称或简称，如北、浙大"
            />
            {schoolPickerOpen && (
              <div
                id="campus-school-options"
                role="listbox"
                aria-label="匹配的学校"
                className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg"
              >
                {schoolOptions.length ? (
                  schoolOptions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={preferences.schoolId === item.id}
                      className="block min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-muted"
                      onClick={() => {
                        setPreferences({ ...preferences, schoolId: item.id });
                        setSchoolQuery(item.name);
                        setSchoolPickerOpen(false);
                      }}
                    >
                      {item.name} · {item.province} · {item.level}
                    </button>
                  ))
                ) : (
                  <p role="status" className="px-3 py-2 text-muted-foreground">
                    没有匹配学校，可在下方申请添加。
                  </p>
                )}
                <button
                  type="button"
                  className="block min-h-11 w-full rounded-lg px-3 py-2 text-left text-muted-foreground hover:bg-muted"
                  onClick={() => {
                    setPreferences({ ...preferences, schoolId: "" });
                    setSchoolQuery("");
                    setSchoolPickerOpen(false);
                  }}
                >
                  暂不选择，先管理日程
                </button>
              </div>
            )}
            <span className="mt-1 block text-xs text-muted-foreground">
              {schoolResults.total
                ? `匹配 ${schoolResults.total} 所学校${schoolResults.total > schoolOptions.length ? `，当前显示前 ${schoolOptions.length} 所` : ""}`
                : "输入名称筛选学校"}
            </span>
          </div>
          <label className="text-sm">
            学院 / 专业
            <input
              className={fieldClass}
              value={preferences.department}
              maxLength={100}
              onChange={(event) =>
                setPreferences({ ...preferences, department: event.target.value })
              }
            />
          </label>
          <label className="text-sm">
            年级 / 班级
            <input
              className={fieldClass}
              maxLength={50}
              value={preferences.grade}
              onChange={(event) => setPreferences({ ...preferences, grade: event.target.value })}
            />
          </label>
          <fieldset className={noticeStyles.interestGroup}>
            <legend className={noticeStyles.interestLegend}>关注内容（优先展示）</legend>
            <div className={noticeStyles.interestOptions}>
              {["教务考试", "奖助评优", "竞赛", "校园活动", "就业实习"].map((interest) => {
                const selected = preferences.interests.includes(interest);
                return (
                  <label
                    key={interest}
                    className={noticeStyles.interestOption}
                    data-selected={selected ? "true" : "false"}
                  >
                    <span className={noticeStyles.interestControl}>
                      <input
                        type="checkbox"
                        className={noticeStyles.interestCheckbox}
                        checked={selected}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            interests: event.target.checked
                              ? [...preferences.interests, interest]
                              : preferences.interests.filter((item) => item !== interest),
                          })
                        }
                      />
                      {selected && (
                        <Check
                          size={14}
                          strokeWidth={2.6}
                          aria-hidden="true"
                          className={noticeStyles.interestCheck}
                        />
                      )}
                    </span>
                    <span className={noticeStyles.interestText}>{interest}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <button disabled={busy} className={buttonClass}>
            保存学校
          </button>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {selectedSchool && hasCampusNoticeSource(selectedSchool.id)
              ? `当前提供${ALL_CAMPUS_SOURCES.filter(
                  (source) => source.schoolId === selectedSchool.id,
                )
                  .map((source) => source.department)
                  .join("、")}的公开通知。`
              : ""}
          </p>
        </form>
      )}
      {mode === "notices" && (
        <CampusSchoolRequest
          onSelectSchool={async (schoolId) => {
            const nextPreferences = { ...state.preferences, schoolId };
            const ok = await mutate({ action: "preferences", preferences: nextPreferences });
            if (ok) {
              setPreferences(nextPreferences);
              setIsSettingsOpen(false);
            }
            return ok;
          }}
        />
      )}
      {isImportOpen && (
        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">我收到的通知</h2>
          <label className="block text-sm">
            通知文字
            <textarea
              rows={4}
              className={fieldClass}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={30000}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              公开原文链接（可选）
              <input
                type="url"
                className={fieldClass}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
            <label className="text-sm">
              原通知 / 消息日期（相对日期需要）
              <CalendarInput
                type="date"
                className={fieldClass}
                value={referenceDate}
                onChange={(event) => setReferenceDate(event.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className={buttonClass} onClick={() => void importNotice()}>
              识别并预览
            </button>
            <label className={buttonClass}>
              上传通知
              <FilePicker
                className="max-w-52 text-xs"
                disabled={busy}
                accept=".pdf,.docx,.txt,.jpg,.jpeg,.png"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importNotice(file);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">支持 PDF、DOCX、TXT、JPG、PNG</p>
          {drafts.map((draft, index) => (
            <div key={draft.event.id} className="space-y-3 rounded-xl bg-muted/40 p-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.selected}
                  onChange={(event) =>
                    setDrafts(
                      drafts.map((item, i) =>
                        i === index ? { ...item, selected: event.target.checked } : item,
                      ),
                    )
                  }
                />
                加入日程
              </label>
              <input
                aria-label={`事项${index + 1}标题`}
                className={fieldClass}
                value={draft.event.title}
                onChange={(event) =>
                  setDrafts(
                    drafts.map((item, i) =>
                      i === index
                        ? { ...item, event: { ...item.event, title: event.target.value } }
                        : item,
                    ),
                  )
                }
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  开始
                  <input
                    className={fieldClass}
                    placeholder="2026-12-01 或 2026-12-01T09:00"
                    value={draft.event.start}
                    onChange={(event) =>
                      setDrafts(
                        drafts.map((item, i) =>
                          i === index
                            ? { ...item, event: { ...item.event, start: event.target.value } }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
                <label className="text-sm">
                  结束 / 截止
                  <input
                    className={fieldClass}
                    placeholder="留空表示待定"
                    value={draft.event.end}
                    onChange={(event) =>
                      setDrafts(
                        drafts.map((item, i) =>
                          i === index
                            ? { ...item, event: { ...item.event, end: event.target.value } }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
              </div>
              <p className="text-xs text-amber-700">{draft.warning}</p>
              <blockquote className="border-l-2 pl-3 text-xs text-muted-foreground">
                {draft.event.note}
              </blockquote>
            </div>
          ))}
          {drafts.length > 0 && (
            <button
              disabled={busy || !drafts.some((draft) => draft.selected)}
              className={buttonClass}
              onClick={() =>
                void mutate({
                  action: "save",
                  events: drafts.filter((draft) => draft.selected).map((draft) => draft.event),
                }).then((ok) => {
                  if (ok) {
                    setDrafts([]);
                    setIsImportOpen(false);
                    setText("");
                    clearDirty();
                    if (mode === "notices") router.push("/me/schedule");
                  }
                })
              }
            >
              确认加入我的日程
            </button>
          )}
        </section>
      )}
      {editor && (
        <EventEditor
          key={`${editor.id}-${editorSession}`}
          resources={resources}
          event={editor}
          revision={state.revision}
          latestEvent={state.events.find((event) => event.id === editor.id)}
          currentSource={[...sourceNotices, ...notices].find(
            (notice) => notice.id === editor.sourceId,
          )}
          busy={busy}
          onCancel={() => setEditor(null)}
          onSave={async (event, baseRevision) => {
            if (await mutate({ action: "save", events: [event] }, baseRevision)) {
              clearDirty();
              setEditor(null);
            } else throw new Error(lastFailure.current || "保存失败，请重试。");
          }}
        />
      )}
      {mode === "schedule" && !initialGoal && reminders.length > 0 && (
        <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <h2 className="flex items-center gap-2 font-medium">
            <Bell className="size-4" />
            近期提醒
          </h2>
          {reminders.map((event) => (
            <div
              key={event.id}
              className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <span>
                {event.title} · {countdownLabel(event.end || event.start, now)}
              </span>
              <button
                className="underline"
                disabled={busy}
                onClick={() =>
                  void mutate({ action: "reminder-read", key: campusReminderKey(event) })
                }
              >
                知道了
              </button>
            </div>
          ))}
        </aside>
      )}
      {tab === "notices" ? (
        <>
          <div className="filter-bar">
            <select
              aria-label="通知分类"
              className={`${fieldClass} max-w-44`}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">全部通知</option>
              {[...new Set(notices.map((notice) => notice.category))].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={unread}
                onChange={(event) => setUnread(event.target.checked)}
              />{" "}
              只看未读
            </label>
            <FilterSheet>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={favoritesOnly}
                  onChange={(event) => setFavoritesOnly(event.target.checked)}
                />
                我的收藏
              </label>
            </FilterSheet>
          </div>
          {notices.length > 0 && (
            <div className={noticeStyles.categoryRow} aria-label="通知分类快捷筛选">
              {["", ...new Set(notices.map((notice) => notice.category))].map((item) => (
                <button
                  key={item || "all"}
                  type="button"
                  aria-pressed={category === item}
                  className={noticeStyles.categoryChip}
                  onClick={() => setCategory(item)}
                >
                  {item || "全部通知"}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 items-center" aria-label="通知筛选结果">
            <span role="status">共 {visibleNotices.length} 条通知</span>
            {category && (
              <button className="filter-chip" onClick={() => setCategory("")}>
                {category} ×
              </button>
            )}
            {unread && (
              <button className="filter-chip" onClick={() => setUnread(false)}>
                只看未读 ×
              </button>
            )}
            {favoritesOnly && (
              <button className="filter-chip" onClick={() => setFavoritesOnly(false)}>
                我的收藏 ×
              </button>
            )}
          </div>
          {refreshError && (
            <div className={noticeStyles.refreshAlert} role="alert">
              <span>
                {refreshError}
                {updatedAt ? `（缓存更新于 ${updatedAt.slice(0, 10)}）` : ""}
              </span>
              <button
                type="button"
                className={noticeStyles.refreshButton}
                disabled={refreshing}
                onClick={() => void refreshNotices()}
              >
                {refreshing ? "重试中…" : "重试"}
              </button>
            </div>
          )}
          {!visibleNotices.length && (
            <WhaleEmptyState
              message={
                notices.length
                  ? "所选类别暂无匹配通知。"
                  : school
                    ? "暂未收录该校通知。"
                    : "选择学校后查看本校通知，也可以先添加个人日程。"
              }
            >
              {notices.length > 0 ? (
                <button
                  className={buttonClass}
                  onClick={() => {
                    setCategory("");
                    setUnread(false);
                    setFavoritesOnly(false);
                  }}
                >
                  查看全部通知
                </button>
              ) : school ? (
                <Link href="/me/schedule" className={buttonClass}>
                  导入通知 / 添加日程 →
                </Link>
              ) : (
                <button
                  className={buttonClass}
                  onClick={() => {
                    setIsSettingsOpen(true);
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLInputElement>("#campus-school-settings input")
                        ?.focus(),
                    );
                  }}
                >
                  查找学校
                </button>
              )}
            </WhaleEmptyState>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {visibleNotices
              .sort((left, right) => {
                const rank = (notice: CampusNotice): number =>
                  Number(state.preferences.interests.includes(notice.category)) +
                  Number(
                    !!state.preferences.department &&
                      notice.text.includes(state.preferences.department),
                  ) +
                  Number(
                    !!state.preferences.grade && notice.text.includes(state.preferences.grade),
                  );
                return (
                  rank(right) - rank(left) || right.publishedAt.localeCompare(left.publishedAt)
                );
              })
              .map((notice) => (
                <article
                  id={`notice-${notice.id}`}
                  key={notice.id}
                  className={noticeStyles.noticeCard}
                >
                  <div className={noticeStyles.noticeMeta}>
                    <span>
                      {notice.department} · {notice.publishedAt}
                    </span>
                    <span className={noticeStyles.readState}>
                      {state.reads[notice.id] !== notice.digest && (
                        <span className={noticeStyles.unreadDot} aria-hidden="true" />
                      )}
                      {state.reads[notice.id] === notice.digest ? "已读" : "未读"}
                    </span>
                  </div>
                  <h2 className={noticeStyles.noticeTitle}>{notice.title}</h2>
                  {notice.withdrawn && (
                    <p className="mt-2 text-sm text-amber-700">
                      该通知已撤回，请查看学校后续安排。
                    </p>
                  )}
                  {!!state.reads[notice.id] && state.reads[notice.id] !== notice.digest && (
                    <p className="mt-2 text-sm text-primary">通知内容已更新</p>
                  )}
                  {!!notice.relatedUrls?.length && (
                    <details className="mt-2 text-sm">
                      <summary>其他发布来源</summary>
                      {notice.relatedUrls.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="block break-all underline"
                        >
                          {url}
                        </a>
                      ))}
                    </details>
                  )}
                  <div className={`${noticeStyles.noticeActions} mt-4`}>
                    {notice.contentStatus !== "external_link" && (
                      <button
                        className={buttonClass}
                        onClick={() => {
                          setOpened(opened === notice.id ? null : notice.id);
                          if (state.reads[notice.id] !== notice.digest)
                            void mutate({ action: "read", id: notice.id, digest: notice.digest });
                        }}
                      >
                        查看通知
                      </button>
                    )}
                    {/(?:提交|上传|报送|提供)[^。\n]{0,60}(?:申请表|证明|报告|附件|材料)/u.test(
                      notice.text,
                    ) &&
                      !notice.withdrawn && (
                        <button
                          disabled={busy}
                          className={buttonClass}
                          onClick={() => void startMaterialReview(notice)}
                        >
                          检查申请材料
                        </button>
                      )}
                    <a
                      href={notice.url}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonClass}
                      onClick={() => {
                        if (
                          notice.contentStatus === "external_link" &&
                          state.reads[notice.id] !== notice.digest
                        )
                          void mutate({ action: "read", id: notice.id, digest: notice.digest });
                      }}
                    >
                      {notice.contentStatus === "external_link" ? "阅读原文 ↗" : "原文"}
                    </a>
                    {notice.listingUrl && (
                      <a
                        href={notice.listingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonClass}
                      >
                        学校发布页 ↗
                      </a>
                    )}
                    <button
                      disabled={busy}
                      className={buttonClass}
                      onClick={() =>
                        void mutate({
                          action: "favorite",
                          id: notice.id,
                          enabled: !state.favorites.includes(notice.id),
                        })
                      }
                    >
                      <Bookmark
                        className={noticeStyles.bookmarkIcon}
                        aria-hidden="true"
                        fill={state.favorites.includes(notice.id) ? "currentColor" : "none"}
                      />
                      {state.favorites.includes(notice.id) ? "取消收藏" : "收藏"}
                    </button>
                    {notice.contentStatus !== "external_link" && (
                      <button
                        disabled={notice.withdrawn}
                        className={buttonClass}
                        onClick={async () => {
                          const { campusImportPreview } = await import("@/lib/campus");
                          const items = campusImportPreview(notice.text, notice.publishedAt);
                          const dated = items.filter((item) => item.start || item.end);
                          preview(dated.length ? dated : items, notice);
                        }}
                      >
                        {state.events.some((event) => event.sourceId === notice.id)
                          ? "已加入 · 再选节点"
                          : "＋ 加入日程"}
                      </button>
                    )}
                  </div>
                  {state.events.some((event) => event.sourceId === notice.id) && (
                    <Link href="/me/schedule" className="mt-3 block text-sm text-primary underline">
                      查看已加入的安排 →
                    </Link>
                  )}
                  {opened === notice.id && (
                    <p className="mt-4 max-h-96 overflow-auto text-sm leading-7 whitespace-pre-wrap">
                      {notice.text}
                    </p>
                  )}
                </article>
              ))}
          </div>
        </>
      ) : (
        <section className="space-y-4">
          <nav className={scheduleStyles.groupBar} aria-label="日程分类">
            {["", ...SCHEDULE_GROUPS].map((item) => (
              <button
                key={item}
                className={scheduleStyles.groupButton}
                aria-pressed={group === item}
                onClick={() => {
                  setGroup(item);
                  const query = new URLSearchParams(location.search);
                  if (item) query.set("group", item);
                  else query.delete("group");
                  window.history.replaceState(null, "", `${location.pathname}?${query}`);
                }}
              >
                {item || "全部"}
              </button>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              课程
              <select
                aria-label="课程筛选"
                className={`${fieldClass} max-w-44`}
                value={course}
                onChange={(event) => setCourse(event.target.value)}
              >
                <option value="">全部课程</option>
                {[...new Set(state.events.map((event) => event.course).filter(Boolean))].map(
                  (item) => (
                    <option key={item}>{item}</option>
                  ),
                )}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showCompleted}
                onChange={(event) => setShowCompleted(event.target.checked)}
              />
              显示已完成
            </label>
            <button
              className={scheduleStyles.secondaryButton}
              onClick={() => setView(view === "list" ? "month" : "list")}
            >
              {view === "list" ? (
                <CalendarDays className="size-4" aria-hidden="true" />
              ) : (
                <List className="size-4" aria-hidden="true" />
              )}
              {view === "list" ? "切换日历" : "近期待办"}
            </button>
          </div>
          <div className={view === "month" ? scheduleStyles.monthLayout : undefined}>
            {view === "month" && (
              <div className={`${scheduleStyles.calendarCard} schedule-calendar min-w-0`}>
                <div className={scheduleStyles.monthHead}>
                  <button
                    type="button"
                    className={scheduleStyles.secondaryButton}
                    aria-label="上个月"
                    onClick={() => changeMonth(-1)}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <label className={`${scheduleStyles.monthTitleWrap} text-sm`}>
                    <span className="sr-only">月份</span>
                    <CalendarInput
                      type="month"
                      value={month}
                      onChange={(event) => {
                        if (event.target.value) {
                          setMonthDirection("");
                          setMonth(event.target.value);
                          selectDay(`${event.target.value}-01`);
                        }
                      }}
                      className={`${fieldClass} max-w-44 text-center`}
                    />
                    <span
                      aria-hidden="true"
                      className={`${scheduleStyles.flipEdge} ${monthDirection === "prev" ? scheduleStyles.flipPrev : monthDirection === "next" ? scheduleStyles.flipNext : ""}`}
                    />
                  </label>
                  <button
                    type="button"
                    className={scheduleStyles.secondaryButton}
                    aria-label="下个月"
                    onClick={() => changeMonth(1)}
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="hidden text-sm text-primary sm:block"
                    onClick={() => {
                      const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
                      setMonthDirection("");
                      setMonth(today.slice(0, 7));
                      selectDay(today);
                    }}
                  >
                    今天
                  </button>
                </div>
                <div className={scheduleStyles.weekGrid}>
                  {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
                    <span key={day} className={scheduleStyles.weekday}>
                      {day}
                    </span>
                  ))}
                  {Array.from(
                    { length: (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7 },
                    (_, i) => (
                      <span key={`empty-${i}`} />
                    ),
                  )}
                  {Array.from(
                    {
                      length: new Date(
                        Number(month.slice(0, 4)),
                        Number(month.slice(5)),
                        0,
                      ).getDate(),
                    },
                    (_, i) => {
                      const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                      const items = dated.filter((node) => scheduleDate(node.value) === date);
                      return (
                        <button
                          key={date}
                          aria-label={`${date}，${items.length}项安排`}
                          aria-pressed={day === date}
                          onClick={() => selectDay(date)}
                          aria-current={
                            date === new Date(now + 8 * 3600000).toISOString().slice(0, 10)
                              ? "date"
                              : undefined
                          }
                          className={`calendar-day ${scheduleStyles.dayButton}`}
                        >
                          <span>{i + 1}</span>
                          {items.length > 0 && (
                            <span className={scheduleStyles.dayCount}>{items.length}项</span>
                          )}
                        </button>
                      );
                    },
                  )}
                </div>
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  点击日期查看当天安排
                </p>
              </div>
            )}
            <div
              key={view === "month" ? day : "list"}
              className={`${scheduleStyles.agendaPanel} ${view === "month" ? scheduleStyles.agendaFade : ""}`}
            >
              <h2 className={scheduleStyles.agendaTitle}>
                {view === "month" ? `${day}的安排` : "近期待办"}
              </h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {(view === "month"
                  ? dated.filter((node) => scheduleDate(node.value) === day)
                  : dated
                ).map(renderNode)}
              </div>
              {!(
                view === "month" ? dated.filter((node) => scheduleDate(node.value) === day) : dated
              ).length && (
                <WhaleEmptyState
                  message={
                    view === "month"
                      ? "这一天暂无安排。"
                      : pendingNodes.length
                        ? "暂无有明确日期的待办，可查看下方“时间待定”或添加日程。"
                        : "暂无待办，可添加日程或选择考试目标。"
                  }
                >
                  <button className="button-primary" onClick={() => openEditor(blankEvent())}>
                    创建个人安排
                  </button>
                </WhaleEmptyState>
              )}
              {pendingNodes.length > 0 && (
                <details
                  id="pending"
                  className="rounded-2xl border bg-card p-5"
                  open={pendingOpen}
                  onToggle={(event) => setPendingOpen(event.currentTarget.open)}
                >
                  <summary className="cursor-pointer font-medium">
                    时间待定 · {pendingNodes.length}
                  </summary>
                  <p className="mt-3 text-sm text-muted-foreground">
                    选定考期或补充时间后，这些事项会按日期展示。
                  </p>
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    {pendingNodes.map(renderNode)}
                  </div>
                </details>
              )}
              {!nodes.length && (
                <Link className="text-sm text-primary underline" href="/me">
                  选择考试目标，或添加自己的课程与作业 →
                </Link>
              )}
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
function EventEditor({
  revision,
  latestEvent,
  currentSource,
  resources,
  event,
  busy,
  onSave,
  onCancel,
}: {
  resources: Array<{ id: string; title: string; subject: string }>;
  event: CampusEvent;
  busy: boolean;
  onSave: (event: CampusEvent, revision: number) => Promise<void>;
  revision: number;
  latestEvent?: CampusEvent;
  onCancel: () => void;
  currentSource?: CampusNotice;
}): ReactElement {
  const [draft, setDraft] = useState(event);
  const [baseRevision, setBaseRevision] = useState(revision);
  const [failure, setFailure] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(event);
  const clearDirty = useUnsavedChanges(dirty, true);
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);
  function cancel(): void {
    if (busy || (dirty && !window.confirm("放弃尚未保存的修改？"))) return;
    clearDirty();
    onCancel();
  }
  const [precision, setPrecision] = useState(
    draft.start.length > 10 || draft.end.length > 10 ? "time" : "date",
  );
  function field(
    key: "title" | "course" | "semester" | "location" | "note",
    label: string,
  ): ReactElement {
    return (
      <label className="text-sm">
        {label}
        <input
          className={fieldClass}
          required={key === "title"}
          maxLength={key === "note" ? 5000 : key === "title" ? 160 : key === "semester" ? 60 : 100}
          value={draft[key]}
          onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        />
      </label>
    );
  }
  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setFailure("");
    try {
      await onSave(draft, baseRevision);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "保存失败，请重试。");
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="schedule-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      className="schedule-editor-dialog m-auto w-[min(44rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-slate-950/40"
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="grid gap-4 rounded-2xl border border-primary/30 bg-card p-5 sm:grid-cols-2"
      >
        <h2 id="schedule-editor-title" className="font-semibold sm:col-span-2">
          安排个人事项
        </h2>
        {failure && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {failure}
          </p>
        )}
        {baseRevision !== revision && (
          <div className="space-y-3 rounded-xl bg-muted p-4 text-sm sm:col-span-2">
            <p>日程已有更新，你的输入仍保留。请核对最新内容后继续。</p>
            <details>
              <summary>最新保存内容</summary>
              <p className="mt-2 whitespace-pre-wrap">
                {latestEvent
                  ? `${latestEvent.title}；${latestEvent.start || "开始待定"}；${latestEvent.end || "截止待定"}；${latestEvent.note}`
                  : "当前没有这条已保存事项；若已删除，请取消编辑。"}
              </p>
            </details>
            <button type="button" className="underline" onClick={() => setBaseRevision(revision)}>
              已核对，继续保存当前编辑
            </button>
          </div>
        )}
        {event.sourceId &&
          (!currentSource ||
            currentSource.withdrawn ||
            currentSource.digest !== event.sourceDigest) && (
            <div className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-950 sm:col-span-2">
              <p>来源通知有变化，原填写内容保留。请核对原文与时间后再确认。</p>
              {currentSource && !currentSource.withdrawn ? (
                <label className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={draft.sourceDigest === currentSource.digest}
                    onChange={(change) =>
                      setDraft({
                        ...draft,
                        sourceDigest: change.target.checked
                          ? currentSource.digest
                          : event.sourceDigest,
                      })
                    }
                  />
                  我已核对最新通知中的安排
                </label>
              ) : (
                <label className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={!draft.sourceId}
                    onChange={(change) =>
                      setDraft({
                        ...draft,
                        sourceId: change.target.checked ? "" : event.sourceId,
                        sourceDigest: change.target.checked ? "" : event.sourceDigest,
                      })
                    }
                  />
                  保留为我自行维护的安排
                </label>
              )}
              {event.sourceUrl && (
                <a href={event.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                  查看原通知
                </a>
              )}
            </div>
          )}
        {field("title", "事项名称")}
        <label className="text-sm">
          类型
          <select
            className={fieldClass}
            value={draft.kind}
            onChange={(event) =>
              setDraft({ ...draft, kind: event.target.value as CampusEvent["kind"] })
            }
          >
            {CAMPUS_KINDS.map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </label>
        {field("course", "课程（可选）")}
        {field("semester", "学期（可选）")}
        <label className="text-sm">
          时间精度
          <select
            className={fieldClass}
            value={precision}
            onChange={(event) => {
              setPrecision(event.target.value);
              setDraft({ ...draft, start: draft.start.slice(0, 10), end: draft.end.slice(0, 10) });
            }}
          >
            <option value="date">仅日期</option>
            <option value="time">具体时刻</option>
          </select>
        </label>
        <label className="text-sm">
          提前提醒
          <select
            className={fieldClass}
            value={draft.reminderHours}
            onChange={(event) =>
              setDraft({
                ...draft,
                reminderHours: Number(event.target.value) as CampusEvent["reminderHours"],
              })
            }
          >
            <option value={0}>不提醒</option>
            <option value={72}>3天</option>
            <option value={24}>1天</option>
            {precision === "time" && <option value={2}>2小时</option>}
          </select>
        </label>
        <label className="text-sm">
          {draft.kind === "考试" ? "开始" : "开始（可选）"}
          <input
            type={precision === "time" ? "datetime-local" : "date"}
            className={fieldClass}
            value={draft.start}
            onChange={(event) => setDraft({ ...draft, start: event.target.value })}
          />
        </label>
        <label className="text-sm">
          {draft.kind === "考试" ? "结束（可选）" : "截止"}
          <input
            type={precision === "time" ? "datetime-local" : "date"}
            className={fieldClass}
            value={draft.end}
            onChange={(event) => setDraft({ ...draft, end: event.target.value })}
          />
        </label>
        <label className="text-sm">
          关联学习资料
          <select
            className={fieldClass}
            value={draft.resourceIds?.[0] || ""}
            onChange={(event) =>
              setDraft({ ...draft, resourceIds: event.target.value ? [event.target.value] : [] })
            }
          >
            <option value="">暂不关联</option>
            {resources.map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resource.subject} · {resource.title}
              </option>
            ))}
          </select>
        </label>
        {field("location", "地点（可选）")}
        {field("note", "备注（可选）")}
        <p className="text-xs text-muted-foreground sm:col-span-2">
          日期可以留空，保存为时间待定。
        </p>
        <div className="flex gap-3 sm:col-span-2">
          <button disabled={busy} className={buttonClass}>
            保存日程
          </button>
          <button type="button" disabled={busy} className={buttonClass} onClick={cancel}>
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
