/**
 * Pure "today" scheduler shared with the home coach view (fixed interface v1).
 *
 * The plan is a preview only: it never mutates its input, never edits long-term
 * daily budgets and never splits, shortens, postpones or deletes a task.
 */
export type EntryKind = "review" | "practice" | "task";

export interface Entry {
  id: string;
  title: string;
  minutes: number | null;
  href: string;
  reason: string;
  locked: boolean;
  kind: EntryKind;
  priority: number;
}

export interface Plan {
  selected: Entry[];
  deferred: Entry[];
  total: number;
  warning: string | null;
}

/** Quick choices offered by the home view; any integer from 1 to 720 is also valid. */
export const TODAY_BUDGET_PRESETS = [10, 25, 40] as const;

export const MINIMUM_BUDGET_MINUTES = 1;
export const MAXIMUM_BUDGET_MINUTES = 720;

/** Lower numbers run first: verified urgent, due review, recent practice, ordinary task. */
export const ENTRY_PRIORITY = {
  urgent: 0,
  dueReview: 10,
  recentPractice: 20,
  normal: 30,
} as const;

const INVALID_BUDGET_WARNING = `可用时间需为 ${MINIMUM_BUDGET_MINUTES}–${MAXIMUM_BUDGET_MINUTES} 的整数分钟，本次未生成可执行安排，请重新选择或输入。`;
const MISSING_ID_REASON = "缺少任务标识，暂未排入";
const INVALID_HREF_REASON = "缺少合法站内入口，暂未排入";
const CONFLICT_LOCKED_REASON = "已锁定，但锁定任务整体存在冲突，需调整可用时间或解锁后安排";
const CONFLICT_OTHER_REASON = "锁定任务待调整，本次未排入";
const INVALID_BUDGET_DEFERRED_REASON = "可用时间无效，本次未排入";

function hasControlOrSpace(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

function hasUnsafeDecodedPath(value: string): boolean {
  if (value.startsWith("//")) return true;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\\" || code <= 0x1f) return true;
  }
  return false;
}

/** Mirrors the project's same-origin link rule without rewriting the link. */
export function isInternalEntryHref(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return false;
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.includes("\\") || hasControlOrSpace(value)) return false;
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.origin !== "https://local.invalid" || !url.pathname.startsWith("/")) return false;
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      return false;
    }
    return !hasUnsafeDecodedPath(decodedPath);
  } catch {
    return false;
  }
}

export function isValidBudgetMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MINIMUM_BUDGET_MINUTES &&
    value <= MAXIMUM_BUDGET_MINUTES
  );
}

function normalizedPriority(priority: unknown): number {
  return typeof priority === "number" && Number.isFinite(priority)
    ? priority
    : ENTRY_PRIORITY.normal;
}

function usableMinutes(minutes: unknown): number | null {
  if (typeof minutes !== "number" || !Number.isInteger(minutes)) return null;
  if (minutes < MINIMUM_BUDGET_MINUTES || minutes > MAXIMUM_BUDGET_MINUTES) return null;
  return minutes;
}

function minutesIssue(minutes: unknown): string {
  if (minutes === null || minutes === undefined) return "时长未知，暂未排入";
  if (typeof minutes !== "number" || Number.isNaN(minutes)) return "时长无效，暂未排入";
  if (!Number.isFinite(minutes)) return "时长无效，暂未排入";
  if (minutes <= 0) return `时长无效（${minutes} 分钟），暂未排入`;
  if (!Number.isInteger(minutes)) return `时长需为整数分钟（${minutes}），暂未排入`;
  return `超过单次上限 ${MAXIMUM_BUDGET_MINUTES} 分钟，暂未排入`;
}

function lockedMinutesIssue(minutes: unknown): string {
  if (minutes === null || minutes === undefined) return "已锁定，但时长未知，无法计入预算";
  return "已锁定，但时长无效，无法计入预算";
}

function displayTitle(entry: Entry): string {
  const title = typeof entry.title === "string" ? entry.title.trim() : "";
  if (!title) return "未命名任务";
  return title.length > 20 ? `${title.slice(0, 20)}…` : title;
}

function describeTitles(items: Array<{ entry: Entry }>): string {
  const first = items[0];
  if (!first) return "";
  const label = `「${displayTitle(first.entry)}」`;
  return items.length === 1 ? label : `${label}等 ${items.length} 项`;
}

function copyEntry(entry: Entry, reason?: string): Entry {
  const href = isInternalEntryHref(entry.href) ? entry.href : "";
  const nextReason = reason === undefined ? entry.reason : reason;
  return {
    id: typeof entry.id === "string" ? entry.id : "",
    title: typeof entry.title === "string" ? entry.title : "",
    minutes: typeof entry.minutes === "number" ? entry.minutes : null,
    href,
    reason: typeof nextReason === "string" ? nextReason : "",
    locked: entry.locked === true,
    kind: entry.kind,
    priority: normalizedPriority(entry.priority),
  };
}

interface Draft {
  entry: Entry;
  index: number;
  locked: boolean;
  minutes: number | null;
  hrefOk: boolean;
  priority: number;
}

/**
 * Builds a deterministic preview for the remaining minutes of today.
 *
 * - Invalid budget: empty selection, explicit warning, every identified entry deferred.
 * - Locked entries are guaranteed first; if any locked entry has unknown/invalid minutes,
 *   an invalid link, or locked minutes exceed the budget, the whole preview stays
 *   non-executable (empty selection + conflict warning + every entry deferred).
 * - Other entries run by ascending priority then original order; an entry that does not
 *   fit is deferred with a readable reason and later smaller entries are still tried.
 * - Duplicate ids keep the first occurrence; later duplicates are ignored.
 */
export function buildTodayPlan(entries: Entry[], budget: number): Plan {
  const list: Entry[] = Array.isArray(entries) ? entries : [];
  const deferred: Array<{ index: number; entry: Entry }> = [];
  const seenIds = new Set<string>();
  const unique: Draft[] = [];

  list.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (id.trim() === "") {
      deferred.push({ index, entry: copyEntry(entry, MISSING_ID_REASON) });
      return;
    }
    if (seenIds.has(id)) return;
    seenIds.add(id);
    unique.push({
      entry,
      index,
      locked: entry.locked === true,
      minutes: usableMinutes(entry.minutes),
      hrefOk: isInternalEntryHref(entry.href),
      priority: normalizedPriority(entry.priority),
    });
  });

  const finishDeferred = (): Entry[] =>
    deferred.sort((left, right) => left.index - right.index).map((item) => item.entry);

  if (!isValidBudgetMinutes(budget)) {
    for (const item of unique) {
      deferred.push({
        index: item.index,
        entry: copyEntry(item.entry, INVALID_BUDGET_DEFERRED_REASON),
      });
    }
    return {
      selected: [],
      deferred: finishDeferred(),
      total: 0,
      warning: INVALID_BUDGET_WARNING,
    };
  }

  const locked = unique.filter((item) => item.locked);
  const lockedMinutesTotal = locked.reduce((sum, item) => sum + (item.minutes ?? 0), 0);
  const unknownLocked = locked.filter((item) => item.minutes === null);
  const invalidHrefLocked = locked.filter((item) => !item.hrefOk);
  const warnings: string[] = [];
  if (unknownLocked.length > 0) {
    warnings.push(
      `锁定任务${describeTitles(unknownLocked)}时长未知或无效，无法确认是否超出可用时间，请补全时长或解除锁定。`,
    );
  }
  if (invalidHrefLocked.length > 0) {
    warnings.push(
      `锁定任务${describeTitles(invalidHrefLocked)}缺少合法站内入口，请检查入口或解除锁定。`,
    );
  }
  if (lockedMinutesTotal > budget) {
    warnings.push(
      `锁定任务合计 ${lockedMinutesTotal} 分钟，超出可用 ${budget} 分钟，请增加可用时间或解除部分锁定。`,
    );
  }

  if (warnings.length > 0) {
    for (const item of unique) {
      let reason: string;
      if (item.locked) {
        if (!item.hrefOk) reason = "已锁定，但缺少合法站内入口，需检查入口或解锁";
        else if (item.minutes === null) reason = lockedMinutesIssue(item.entry.minutes);
        else reason = CONFLICT_LOCKED_REASON;
      } else if (!item.hrefOk) {
        reason = INVALID_HREF_REASON;
      } else if (item.minutes === null) {
        reason = minutesIssue(item.entry.minutes);
      } else {
        reason = CONFLICT_OTHER_REASON;
      }
      deferred.push({ index: item.index, entry: copyEntry(item.entry, reason) });
    }
    return {
      selected: [],
      deferred: finishDeferred(),
      total: 0,
      warning: warnings.join(" "),
    };
  }

  const selected: Entry[] = locked.map((item) => copyEntry(item.entry));
  let remaining = budget - lockedMinutesTotal;
  const accepted = new Set<number>();

  const candidates = unique
    .filter((item) => !item.locked && item.hrefOk && item.minutes !== null)
    .sort((left, right) => left.priority - right.priority || left.index - right.index);

  for (const item of candidates) {
    const minutes = item.minutes;
    if (minutes === null) continue;
    if (minutes <= remaining) {
      remaining -= minutes;
      accepted.add(item.index);
      selected.push(copyEntry(item.entry));
    } else {
      const reason =
        remaining > 0
          ? `还剩 ${remaining} 分钟，这项需要 ${minutes} 分钟`
          : `时间已排满，这项需要 ${minutes} 分钟`;
      deferred.push({ index: item.index, entry: copyEntry(item.entry, reason) });
    }
  }

  for (const item of unique) {
    if (item.locked || accepted.has(item.index)) continue;
    if (!item.hrefOk) {
      deferred.push({ index: item.index, entry: copyEntry(item.entry, INVALID_HREF_REASON) });
    } else if (item.minutes === null) {
      deferred.push({
        index: item.index,
        entry: copyEntry(item.entry, minutesIssue(item.entry.minutes)),
      });
    }
  }

  const total = selected.reduce((sum, item) => sum + (item.minutes ?? 0), 0);
  return {
    selected,
    deferred: finishDeferred(),
    total,
    warning: null,
  };
}
