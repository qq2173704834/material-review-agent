import { DAILY_MAX, DAILY_MIN, DAYS_MAX, sortPlanDays } from "../../domain/preparation.ts";

/** 日期一律以本地业务日 YYYY-MM-DD 表示，按 UTC 正午做纯日加减，避免时区截日。 */
const DAY_MS = 86400000;
const WEEK_TEXT = "一二三四五六日";

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export interface DayParts {
  year: number;
  month: number;
  date: number;
}

export function parseDay(day: string): DayParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, date));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== date
  )
    return null;
  return { year, month, date };
}

export function formatDay(year: number, month: number, date: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(date)}`;
}

function dayTime(day: string): number {
  const parts = parseDay(day);
  if (!parts) throw new Error(`无效日期：${day}`);
  return Date.UTC(parts.year, parts.month - 1, parts.date);
}

export function shiftDay(day: string, offset: number): string {
  const next = new Date(dayTime(day) + offset * DAY_MS);
  return formatDay(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** 周一为 0，周日为 6。 */
export function weekdayIndex(day: string): number {
  return (new Date(dayTime(day)).getUTCDay() + 6) % 7;
}

export function weekdayLabel(day: string): string {
  return `周${WEEK_TEXT[weekdayIndex(day)] ?? ""}`;
}

export function monthKey(day: string): string {
  return day.slice(0, 7);
}

export function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return `${match[1]} 年 ${Number(match[2])} 月`;
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export interface CalendarCell {
  day: string;
  inMonth: boolean;
}

/** 周一至周日七列；月末行不足六周时只渲染 35 格。 */
export function monthCells(month: string): CalendarCell[] {
  if (!isValidMonth(month)) return [];
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const first = formatDay(year, m, 1);
  const start = shiftDay(first, -weekdayIndex(first));
  const cells: CalendarCell[] = Array.from({ length: 42 }, (_, index) => {
    const day = shiftDay(start, index);
    return { day, inMonth: monthKey(day) === month };
  });
  return cells.slice(35).some((cell) => cell.inMonth) ? cells : cells.slice(0, 35);
}

export type RangeResult =
  { ok: true; dates: string[] } | { ok: false; reason: "overflow"; max: number };

/**
 * 以冻结集合 base 为基准，把 a 到 b（含两端，按日历顺序）整段加选或减选。
 * 逆拖与回缩都从 base 重算，因此结果只取决于当前指针日期。
 */
export function resolveRange(
  base: readonly string[],
  a: string,
  b: string,
  op: "add" | "remove",
): RangeResult {
  const lo = a <= b ? a : b;
  const hi = a <= b ? b : a;
  if (op === "remove") {
    return { ok: true, dates: sortPlanDays(base.filter((day) => day < lo || day > hi)) };
  }
  const next = new Set(base);
  let cursor = lo;
  let guard = 0;
  while (cursor <= hi) {
    next.add(cursor);
    if (next.size > DAYS_MAX) return { ok: false, reason: "overflow", max: DAYS_MAX };
    cursor = shiftDay(cursor, 1);
    guard += 1;
    if (guard > 4000) return { ok: false, reason: "overflow", max: DAYS_MAX };
  }
  return { ok: true, dates: sortPlanDays(next) };
}

export function nextDays(today: string, count = 7): string[] {
  return Array.from({ length: count }, (_, index) => shiftDay(today, index));
}

export function formatMonthDay(day: string): string {
  const parts = parseDay(day);
  return parts ? `${parts.month}月${parts.date}日` : day;
}

export function formatYearMonthDay(day: string): string {
  const parts = parseDay(day);
  return parts ? `${parts.year}年${parts.month}月${parts.date}日` : day;
}

/** 与参照日同年写 M月D日，跨年（含跨年草稿）写全年。 */
export function prettyDay(day: string, referenceDay: string): string {
  if (!day) return "未排期";
  if (day.slice(0, 4) === referenceDay.slice(0, 4)) return formatMonthDay(day);
  return formatYearMonthDay(day);
}

export interface DayGroup {
  start: string;
  end: string;
}

export function groupConsecutive(days: readonly string[]): DayGroup[] {
  const sorted = sortPlanDays(days);
  const groups: DayGroup[] = [];
  for (const day of sorted) {
    const last = groups[groups.length - 1];
    if (last && shiftDay(last.end, 1) === day) last.end = day;
    else groups.push({ start: day, end: day });
  }
  return groups;
}

/** 把已选日压缩成连续段；间断日绝不画成连续区间。 */
export function summarizeDates(days: readonly string[], referenceDay: string): string {
  const groups = groupConsecutive(days);
  if (!groups.length) return "还没有选择学习日";
  return groups
    .map((group) =>
      group.start === group.end
        ? prettyDay(group.start, referenceDay)
        : `${prettyDay(group.start, referenceDay)} 至 ${prettyDay(group.end, referenceDay)}`,
    )
    .join("、");
}

export function isValidDailyMinutes(value: number | null | undefined): value is number {
  return (
    typeof value === "number" && Number.isInteger(value) && value >= DAILY_MIN && value <= DAILY_MAX
  );
}

export function dailyMinutesError(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value))
    return "请填写每天学习时长（5–720 的整数）。";
  if (!Number.isInteger(value) || value < DAILY_MIN || value > DAILY_MAX)
    return "请填写 5–720 的整数。";
  return "";
}

export function totalParts(totalMinutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

export function minutesText(totalMinutes: number): string {
  const { hours, minutes } = totalParts(totalMinutes);
  if (hours && minutes) return `${hours} 小时 ${minutes} 分`;
  if (hours) return `${hours} 小时`;
  return `${minutes} 分钟`;
}

export function ariaDayLabel(day: string, today: string): string {
  const parts = parseDay(day);
  if (!parts) return day;
  return `${parts.year}年${parts.month}月${parts.date}日 ${weekdayLabel(day)}${day === today ? " 今天" : ""}`;
}

export function createdAtText(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return iso;
  return new Date(time).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function dayRangeLabel(dates: readonly string[], referenceDay: string): string {
  const sorted = sortPlanDays(dates);
  if (!sorted.length) return "未选择日期";
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  if (first === last) return prettyDay(first, referenceDay);
  return `${prettyDay(first, referenceDay)} 至 ${prettyDay(last, referenceDay)}`;
}
