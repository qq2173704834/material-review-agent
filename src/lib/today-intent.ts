/**
 * Rule-based Chinese time intent parser for the home "one sentence trial plan".
 *
 * Only two families are accepted, always for this single session:
 * 1. an explicit duration ("今晚只有 20 分钟", "一个半小时", "1 小时 15 分钟");
 * 2. an explicit today's end time ("学到今晚九点半", "学到 21:30"), converted to
 *    the remaining whole minutes in the project time zone (Asia/Shanghai).
 *
 * Long-term settings, already-spent time, countdowns, question counts, negations,
 * extra requirements, ambiguous/conflicting/out-of-range values are never treated
 * as available time; they return "clarify" with a readable explanation.
 */
export type TodayIntentOk = { kind: "ok"; minutes: number; summary: string };
export type TodayIntentClarify = { kind: "clarify"; message: string };
export type TodayIntentInvalid = { kind: "invalid"; message: string };
export type TodayIntentResult = TodayIntentOk | TodayIntentClarify | TodayIntentInvalid;

export const TODAY_INTENT_MAX_CHARACTERS = 80;
export const TODAY_INTENT_MIN_MINUTES = 1;
export const TODAY_INTENT_MAX_MINUTES = 720;

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const CHINESE_NUMERAL = "零一二两三四五六七八九十百千";

const MESSAGE_TOO_LONG = `这句话太长了（最多 ${TODAY_INTENT_MAX_CHARACTERS} 个字），请用一句短语说明本次可用时间，例如“今晚只有 20 分钟”。`;
const MESSAGE_NOW_INVALID = "当前时间无效，无法计算本次可用时间，请刷新页面后重新试排。";
const MESSAGE_LONG_TERM =
  "这句话更像长期或重复的学习安排；这里只试排本次可用时间，不会改动长期每日预算。请直接说“今晚只有 20 分钟”。";
const MESSAGE_OTHER_DATE =
  "这里只试排今天（含今晚）的安排，不会静默改到其它日期；请说明今天还能学多久，例如“今晚只有 20 分钟”。";
const MESSAGE_COUNTDOWN =
  "这看起来是考试倒计时或报名日期，不是本次可用学习时间；请直接说本次能学多久，例如“今晚只有 20 分钟”。";
const MESSAGE_QUANTITY =
  "这句话说的是题量或任务数量，不是可用分钟数；请只说明本次能学多久，例如“今晚只有 20 分钟”。";
const MESSAGE_STUDIED =
  "这句话说的是已经用掉的时间，不是本次还能安排的时间；请直接说本次可用多久，例如“今晚只有 20 分钟”。";
const MESSAGE_EXTRA =
  "这句话还包含对任务的额外要求（例如指定或排除某项、先做别的）；这里只按可用时间试排，不能静默忽略这些条件。请只说明本次能学多久，任务取舍可在预览里查看。";
const MESSAGE_NEGATION =
  "这句话听起来是不安排、没时间或对时间的否定/不确定说法；本功能只在你给出一个明确的可用时长时试排，例如“今晚只有 20 分钟”。";
const MESSAGE_UNCERTAIN =
  "这个说法不够确定（例如“左右 / 至少 / 不到 / 一会儿”）；请给出一个确定的可用分钟数或明确的结束时间，例如“今晚只有 20 分钟”或“学到晚上九点半”。";
const MESSAGE_MULTI_GOAL =
  "这句话涉及多个目标或分段安排；这里一次只按一个本次可用总时长试排，请只说明总共能学多久，例如“今晚只有 20 分钟”。";
const MESSAGE_RANGE =
  "这看起来是一段范围而不是确定时长；请只给出一个确定的分钟数或一个结束时间，例如“今晚只有 20 分钟”。";
const MESSAGE_START_TIME =
  "这里只按“从现在到结束时间”计算剩余时间，不按指定的开始时间；请直接说“学到晚上九点半”或“今晚只有 60 分钟”。";
const MESSAGE_NEGATIVE = "可用时间不能是负数，请在 1–720 分钟之间说明一个确定时长。";
const MESSAGE_CONFLICT =
  "这句话里同时出现了多个时长或“时长 + 结束时间”；本次只能按一个确定的时间试排，请只保留一个，例如“今晚只有 20 分钟”或“学到晚上九点半”。";
const MESSAGE_NO_TIME =
  "没有识别到可用时间，请用一句短语说明，例如“今晚只有 20 分钟”或“学到晚上九点半”。";
const MESSAGE_TIME_HINT =
  "请说出具体的结束时间，例如“学到晚上九点半”或“学到 21:30”；如果只知道时长，也可以说“今晚只有 20 分钟”。";
const MESSAGE_EMPTY = "请先说说这次能学多久，例如“今晚只有 20 分钟”。";

const LONG_TERM_PATTERN =
  /每(?:天|日|晚|早|周|星期|个月|月|年|次|回|节课?)|天天|一周|这周|本周|下周|上周|周末|工作日|平时|平常|长期|每天|每周|每月|每年|规律/u;
const OTHER_DATE_PATTERN =
  /明天|后天|大后天|昨天|前天|周末|(?:[上下这]|本)个?(?:周|星期|礼拜)|下个?月|上个?月|明年|去年|后年|(?:周|星期|礼拜)[一二三四五六日天]/u;
const COUNTDOWN_PATTERN =
  /倒计时|(?:距离|离).{0,10}(?:考试|开考|考研|报名|截止|比赛|答辩|面试|期末|期中|四六级|开学)|(?:考前|考试前).{0,4}(?:\d+|[一二两三四五六七八九十百]+)\s*(?:分钟|小时|天|周|个月|月|年)|(?:还有|只剩?)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:分钟|个?小时|天|周|星期|个月|月|年)[^，。；！？]{0,8}(?:考试|开考|截止|报名|交卷|答辩|面试|比赛|考研)|(?:还有|只剩?)\s*(?:\d+|[一二两三四五六七八九十百]+)\s*(?:天|周|星期|个月|月|年)|(?:\d+|[一二两三四五六七八九十百]+)\s*(?:天|周|星期|个月|月|年)(?:后|之后|以后)[^，。；！？]{0,6}(?:考试|开考|报名|截止|开学|考研)|(?:考试|开考|报名|截止|答辩|面试|比赛|期末|期中).{0,4}(?:还有|倒计时|剩)/u;
const QUANTITY_PATTERN =
  /(?:\d+|[一二两三四五六七八九十百]+)\s*(?:道题|道|个题|题|篇|页|个单词|个词|遍)/u;
const STUDIED_PATTERN =
  /(?:已经|已|刚|刚刚|才)\s*(?:开始|继续)?\s*(?:学习|学|复习|做题|做|练|练习|背|听|看|读|写|完成|打卡|刷题|用了|花了|用|花|过去|过了?)|(?:学习|学|复习|做题|做|练|练习|背|听|看|读|写)(?:了|过|完)\s*(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+|半|几|一?会儿?|多久|很久)\s*(?:分钟|个?小时|钟头|分|天|周|个月|上午|下午|晚上)?|(?:用了|花了|耗时|用时|已用|已经用了?)\s*(?:\d+|[一二两三四五六七八九十百半几]+)/u;
const RANGE_PATTERN =
  /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)\s*(?:-|~|—|–|至|到)\s*(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)\s*(?:分钟|个?小时|钟头)/u;
const START_TIME_PATTERN =
  /(?:从|自)\s*(?:今天|今晚|现在|凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜间)?\s*(?:\d{1,2}\s*(?::\s*\d{1,2}|[点时])|[一二两三四五六七八九十]{1,3}\s*[点时])|(?:\d{1,2}\s*(?::\s*\d{1,2}|[点时](?:半|一刻|三刻|\d{1,2}分?)?|[点时])|[一二两三四五六七八九十]{1,3}\s*[点时](?:半|一刻|三刻|\d{1,2}分?|分?)?)\s*(?:开始|起)/u;
const UNCERTAIN_PATTERN =
  /左右|大约|大概|差不多|将近|上下|不到|不只|不止|至少|最少|起码|以上|及?以下|多(?:分钟|小时)|(?:分钟|小时)多|[一二两三四五六七八九十]?来(?:分钟|个?小时|钟头)|几(?:分钟|个?小时|天)|一会儿?|待会儿?|等会儿?|过会儿?|晚点|稍后|看情况|随便|再说|估计|可能|或者|还是|要么|半天|很久|好久|约\s*(?:\d|[一二两三四五六七八九十百])/u;
const MULTI_GOAL_PATTERN =
  /各\s*(?:\d+|[一二两三四五六七八九十百半]+)|各(?:科|门|自|有|占|项)|分别|每(?:科|门|个目标|个科目|本|章)|多个目标|(?:两|二|三|四|五|多|几)\s*个?\s*(?:目标|科目|考试)|同时\s*(?:准备|复习|备考|安排|学|做)|英语.{0,4}(?:和|与|及|、).{0,4}数学|数学.{0,4}(?:和|与|及|、).{0,4}英语/u;
const NEGATIVE_NUMBER_PATTERN =
  /(?:^|[\s，,。；;、:：]|[^\d钟时点分])(?:-|−|负)\s*(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)(?:\s*(?:分钟|个?小时|钟头))?/u;
const EXTRA_REQUIREMENT_PATTERN =
  /(?:^|[^特])别\s*(?:给我|帮我)?\s*(?:安排了?|排|做|学|看|听|复习|练|背|刷|选|加|放)|(?:不要|不用|不许|不能|不可|无需|不必)\s*(?:给我|帮我)?\s*(?:安排了?|排|做|学|看|听|复习|练|背|刷|选|加|放)|(?:只|仅)\s*(?:安排|排|做|看|听|复习|练|背|刷|留|选)|除了|除此之外|优先|避开|跳过|去掉|删掉|删除|取消掉?|换成|改成|改为|调整为?|先不|先别|先把|先去|先完成|先做完|先学完|先看完|先复习完|先休息|先睡|先吃饭|另外|顺便|接着再|然后再|再开始|再继续|之后再|(?:等|待)[^，。；！？]{0,8}(?:再|后)|(?:之后|以后)(?:再|才|开始)|先[^，。；！？]{1,8}(?:再|然后)/u;
const NEGATION_PATTERN =
  /不(?:是|到|只|止|够|足|学了?|想|打算|准备|可以?(?:学|安排|排|复习|练|做|看|听)?|能(?:学|安排|排|复习|练|做|看|听)?|太想|复习|练习?|做|看|听|安排|要学)|没(?:有)?\s*(?:多少|什么|几)?\s*(?:时间|空|空儿|精力|心情|法|精神|状态)|没(?:有)?\s*(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+|半|多少|几)\s*(?:分钟|个?小时|钟头)|(?:^|[^特])别\s*(?:安排了?|排|学了?|复习|再学|计划|规划)|不用|不必|无需|算了|放弃|不考了|不行|不太行|没戏|免了|不了|来不及|不成/u;

const CHINESE_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};
const CHINESE_UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

const TARGET_SUFFIXES = ["结束", "截止", "为止", "就停", "收工", "停", "就结束"];

interface SpanHit {
  start: number;
  end: number;
  minutes: number | null;
}

interface ClockToken {
  start: number;
  end: number;
  period: string | null;
  raw: string;
  rawHourText: string;
  rawHour: number;
  minute: number;
  hourHadLeadingZero: boolean;
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function clarify(message: string): TodayIntentClarify {
  return { kind: "clarify", message };
}

function invalid(message: string): TodayIntentInvalid {
  return { kind: "invalid", message };
}

/** Calendar date of `nowIso` in Asia/Shanghai, or "" when the timestamp is invalid. */
export function shanghaiDateKey(nowIso: string): string {
  const timestamp = Date.parse(nowIso);
  if (!Number.isFinite(timestamp)) return "";
  const shifted = new Date(timestamp + SHANGHAI_OFFSET_MS);
  return `${shifted.getUTCFullYear()}-${padTwo(shifted.getUTCMonth() + 1)}-${padTwo(shifted.getUTCDate())}`;
}

function normalizeText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, " ").trim();
}

function parseChineseNumber(value: string): number | null {
  if (value.length === 0) return null;
  let total = 0;
  let section = 0;
  let current = 0;
  let seen = false;
  let previousWasDigit = false;
  let previousDigitWasZero = false;
  for (const char of value) {
    const digit = CHINESE_DIGITS[char];
    if (digit !== undefined) {
      if (previousWasDigit && !previousDigitWasZero) return null;
      current = digit;
      previousWasDigit = true;
      previousDigitWasZero = digit === 0;
      seen = true;
      continue;
    }
    const unit = CHINESE_UNITS[char];
    if (unit === undefined) return null;
    if (current === 0 && !previousWasDigit) current = 1;
    section += current * unit;
    current = 0;
    previousWasDigit = false;
    previousDigitWasZero = false;
    seen = true;
    if (unit === 1000) {
      total += section;
      section = 0;
    }
  }
  if (!seen) return null;
  return total + section + current;
}

function normalizeMinutesValue(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 1e6) / 1e6;
}

function collectMatches(
  pattern: RegExp,
  text: string,
  resolve: (match: RegExpExecArray) => number | null,
  target: SpanHit[],
): void {
  pattern.lastIndex = 0;
  let match = pattern.exec(text);
  while (match !== null) {
    target.push({
      start: match.index,
      end: match.index + match[0].length,
      minutes: resolve(match),
    });
    if (match[0].length === 0) pattern.lastIndex += 1;
    match = pattern.exec(text);
  }
}

function scanDurationHits(text: string): SpanHit[] {
  const hits: SpanHit[] = [];
  collectMatches(
    /(\d+)\s*个半\s*(?:小时|钟头)/gu,
    text,
    (match) => Number(match[1]) * 60 + 30,
    hits,
  );
  collectMatches(
    new RegExp(`([${CHINESE_NUMERAL}]+)\\s*个半\\s*(?:小时|钟头)`, "gu"),
    text,
    (match) => {
      const hours = parseChineseNumber(match[1] ?? "");
      return hours === null ? null : hours * 60 + 30;
    },
    hits,
  );
  collectMatches(/半\s*个?\s*(?:小时|钟头)/gu, text, () => 30, hits);
  collectMatches(/一刻钟/gu, text, () => 15, hits);
  collectMatches(
    /(\d+(?:\.\d+)?)\s*个?\s*(?:小时|钟头)(?:\s*(?:零|又)\s*)?(?:(\d+(?:\.\d+)?)\s*分(?:钟)?|(半))?/gu,
    text,
    (match) => {
      let total = Number(match[1]) * 60;
      if (match[2] !== undefined) total += Number(match[2]);
      else if (match[3] !== undefined) total += 30;
      return normalizeMinutesValue(total);
    },
    hits,
  );
  collectMatches(
    new RegExp(
      `([${CHINESE_NUMERAL}]+)\\s*个?\\s*(?:小时|钟头)(?:\\s*(?:零|又)\\s*)?(?:([${CHINESE_NUMERAL}]+)\\s*分(?:钟)?|(半))?`,
      "gu",
    ),
    text,
    (match) => {
      const hours = parseChineseNumber(match[1] ?? "");
      if (hours === null) return null;
      let total = hours * 60;
      if (match[2] !== undefined) {
        const minutes = parseChineseNumber(match[2]);
        if (minutes === null) return null;
        total += minutes;
      } else if (match[3] !== undefined) total += 30;
      return total;
    },
    hits,
  );
  collectMatches(
    /(\d+(?:\.\d+)?)\s*分钟/gu,
    text,
    (match) => normalizeMinutesValue(Number(match[1])),
    hits,
  );
  collectMatches(
    new RegExp(`([${CHINESE_NUMERAL}]+)\\s*分钟`, "gu"),
    text,
    (match) => parseChineseNumber(match[1] ?? ""),
    hits,
  );
  return hits;
}

function selectNonOverlapping(hits: SpanHit[]): SpanHit[] {
  const ordered = [...hits].sort(
    (left, right) => left.start - right.start || right.end - right.start - (left.end - left.start),
  );
  const accepted: SpanHit[] = [];
  for (const hit of ordered) {
    const previous = accepted[accepted.length - 1];
    if (previous && hit.start < previous.end) continue;
    accepted.push(hit);
  }
  return accepted;
}

function scanClockTokens(text: string): ClockToken[] {
  const pattern =
    /(?:今天)?(凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|今晚|夜里|夜间)?\s*(?:(\d{1,2})\s*:\s*(\d{2})|(?:(\d{1,2})|([零一二两三四五六七八九十]{1,3}))\s*[点时](?:\s*(半|一刻|三刻|整|正|(\d{1,2})\s*分?|([零一二两三四五六七八九十]{1,3})\s*分?))?)/gu;
  const tokens: ClockToken[] = [];
  pattern.lastIndex = 0;
  let match = pattern.exec(text);
  while (match !== null) {
    if (match[0].length === 0) {
      pattern.lastIndex += 1;
      match = pattern.exec(text);
      continue;
    }
    const raw = match[0].trim();
    const period = match[1] ?? null;
    let rawHourText: string;
    let rawHour: number;
    let minute = 0;
    if (match[2] !== undefined && match[3] !== undefined) {
      rawHourText = match[2];
      rawHour = Number(match[2]);
      minute = Number(match[3]);
    } else {
      rawHourText = match[4] ?? match[5] ?? "";
      rawHour =
        match[4] !== undefined ? Number(match[4]) : (parseChineseNumber(match[5] ?? "") ?? NaN);
      const suffixWord = match[6];
      const suffixDigits = match[7];
      const suffixChinese = match[8];
      if (suffixWord === "半") minute = 30;
      else if (suffixWord === "一刻") minute = 15;
      else if (suffixWord === "三刻") minute = 45;
      else if (suffixWord === "整" || suffixWord === "正") minute = 0;
      else if (suffixDigits !== undefined) minute = Number(suffixDigits);
      else if (suffixChinese !== undefined) {
        const parsed = parseChineseNumber(suffixChinese);
        minute = parsed === null ? NaN : parsed;
      }
    }
    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
      period,
      raw,
      rawHourText,
      rawHour,
      minute,
      hourHadLeadingZero: /^0\d$/u.test(rawHourText),
    });
    match = pattern.exec(text);
  }
  return tokens;
}

function hasTargetPrefix(before: string): boolean {
  const trimmed = before.trimEnd();
  if (!trimmed.endsWith("到")) return false;
  const previous = trimmed.length >= 2 ? trimmed.charAt(trimmed.length - 2) : "";
  return previous !== "钟" && previous !== "时" && previous !== "点" && previous !== "分";
}

function hasTargetSuffix(after: string): boolean {
  const trimmed = after.trimStart();
  return TARGET_SUFFIXES.some((suffix) => trimmed.startsWith(suffix));
}

type ResolvedClock = { hour: number; minute: number } | { problem: string };

function resolveClockToken(token: ClockToken): ResolvedClock {
  if (
    !Number.isFinite(token.rawHour) ||
    !Number.isFinite(token.minute) ||
    token.rawHour > 24 ||
    token.rawHour < 0 ||
    token.minute < 0 ||
    token.minute > 59
  ) {
    return {
      problem: `“${token.raw}”不是有效的钟点时间，请重新说明，例如“学到晚上九点半”或“学到 21:30”。`,
    };
  }
  if (token.rawHour === 24 && token.minute !== 0) {
    return { problem: `“${token.raw}”不是有效的钟点时间，请重新说明。` };
  }
  const period = token.period;
  const hour = token.rawHour;
  if (period === null) {
    const isAmbiguous = hour >= 1 && hour <= 12 && !token.hourHadLeadingZero;
    if (isAmbiguous) {
      return {
        problem: `“${token.raw}”没有说明上午还是晚上，请说“今晚九点半”或用 24 小时制“21:30”。`,
      };
    }
    return { hour, minute: token.minute };
  }
  if (hour > 12) {
    return {
      problem: `“${token.raw}”同时用了时段词和 24 小时制，请只保留一种说法，例如“今晚九点半”或“21:30”。`,
    };
  }
  if (hour === 0) {
    if (period === "凌晨" || period === "夜里" || period === "夜间") {
      return { hour: 0, minute: token.minute };
    }
    return {
      problem: `“${token.raw}”的时段和钟点对不上，请改用 24 小时制或更明确的说法，例如“今晚九点半”。`,
    };
  }
  if (period === "凌晨") {
    return { hour: hour === 12 ? 0 : hour, minute: token.minute };
  }
  if (period === "清晨" || period === "早上" || period === "早晨" || period === "上午") {
    return { hour, minute: token.minute };
  }
  if (period === "中午") {
    return { hour: hour >= 1 && hour <= 5 ? hour + 12 : hour, minute: token.minute };
  }
  if (hour === 12) {
    if (token.minute !== 0) {
      return {
        problem: `“${token.raw}”接近次日，请直接说明可用分钟数，例如“今晚只有 90 分钟”。`,
      };
    }
    return { hour: 24, minute: 0 };
  }
  return { hour: hour + 12, minute: token.minute };
}

interface ShanghaiParts {
  year: number;
  month: number;
  day: number;
}

function shanghaiParts(timestamp: number): ShanghaiParts {
  const shifted = new Date(timestamp + SHANGHAI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function resolveTargetClock(
  token: ClockToken,
  nowMs: number,
): { ok: true; minutes: number; label: string } | { ok: false; message: string } {
  const resolved = resolveClockToken(token);
  if ("problem" in resolved) return { ok: false, message: resolved.problem };
  const parts = shanghaiParts(nowMs);
  const targetMs =
    resolved.hour === 24
      ? Date.UTC(parts.year, parts.month - 1, parts.day + 1, 0, 0, 0) - SHANGHAI_OFFSET_MS
      : Date.UTC(parts.year, parts.month - 1, parts.day, resolved.hour, resolved.minute, 0) -
        SHANGHAI_OFFSET_MS;
  const remainingMinutes = Math.floor((targetMs - nowMs) / 60000);
  const label = `${padTwo(resolved.hour)}:${padTwo(resolved.minute)}`;
  if (remainingMinutes < 1) {
    return {
      ok: false,
      message: `今天 ${label} 已经过去或不足 1 分钟，不会自动顺延到明天；请直接说明可用分钟数，例如“今晚只有 20 分钟”。`,
    };
  }
  if (remainingMinutes > TODAY_INTENT_MAX_MINUTES) {
    return {
      ok: false,
      message: `从当前时间到 ${label} 共 ${remainingMinutes} 分钟，超过单次上限 ${TODAY_INTENT_MAX_MINUTES} 分钟；请缩短时段或直接说明可用分钟数。`,
    };
  }
  return { ok: true, minutes: remainingMinutes, label };
}

function formatDurationResult(minutes: number): TodayIntentResult {
  if (minutes === 0) {
    return clarify(
      `可用时间至少 ${TODAY_INTENT_MIN_MINUTES} 分钟，你给出的是 0 分钟；请重新说明（单次最多 ${TODAY_INTENT_MAX_MINUTES} 分钟）。`,
    );
  }
  if (minutes > TODAY_INTENT_MAX_MINUTES) {
    return clarify(
      `本次可用时间最多 ${TODAY_INTENT_MAX_MINUTES} 分钟（12 小时），你给出的是 ${minutes} 分钟；请缩短时段或分成多次安排。`,
    );
  }
  return { kind: "ok", minutes, summary: `本次可用 ${minutes} 分钟` };
}

export function parseTodayIntent(text: string, nowIso: string): TodayIntentResult {
  if (typeof text !== "string") return invalid(MESSAGE_EMPTY);
  const rawTrimmed = text.trim();
  if (rawTrimmed.length === 0) return invalid(MESSAGE_EMPTY);
  const nowMs = typeof nowIso === "string" ? Date.parse(nowIso) : NaN;
  if (!Number.isFinite(nowMs)) return invalid(MESSAGE_NOW_INVALID);
  if (rawTrimmed.length > TODAY_INTENT_MAX_CHARACTERS * 4) return clarify(MESSAGE_TOO_LONG);
  const normalized = normalizeText(text);
  if (normalized.length === 0) return invalid(MESSAGE_EMPTY);
  if (normalized.length > TODAY_INTENT_MAX_CHARACTERS) return clarify(MESSAGE_TOO_LONG);

  if (LONG_TERM_PATTERN.test(normalized)) return clarify(MESSAGE_LONG_TERM);
  if (OTHER_DATE_PATTERN.test(normalized)) return clarify(MESSAGE_OTHER_DATE);
  if (COUNTDOWN_PATTERN.test(normalized)) return clarify(MESSAGE_COUNTDOWN);
  if (QUANTITY_PATTERN.test(normalized)) return clarify(MESSAGE_QUANTITY);
  if (STUDIED_PATTERN.test(normalized)) return clarify(MESSAGE_STUDIED);
  if (RANGE_PATTERN.test(normalized)) return clarify(MESSAGE_RANGE);
  if (START_TIME_PATTERN.test(normalized)) return clarify(MESSAGE_START_TIME);
  if (UNCERTAIN_PATTERN.test(normalized)) return clarify(MESSAGE_UNCERTAIN);
  if (MULTI_GOAL_PATTERN.test(normalized)) return clarify(MESSAGE_MULTI_GOAL);
  if (NEGATIVE_NUMBER_PATTERN.test(normalized)) return clarify(MESSAGE_NEGATIVE);
  if (EXTRA_REQUIREMENT_PATTERN.test(normalized)) return clarify(MESSAGE_EXTRA);
  if (NEGATION_PATTERN.test(normalized)) return clarify(MESSAGE_NEGATION);

  const clockTokens = scanClockTokens(normalized);
  const markedClocks = clockTokens.filter((token) => {
    const before = normalized.slice(0, token.start);
    const after = normalized.slice(token.end);
    return hasTargetPrefix(before) || hasTargetSuffix(after);
  });
  const markedClockSpans = markedClocks.map((token) => ({ start: token.start, end: token.end }));
  const durationHits = selectNonOverlapping(scanDurationHits(normalized)).filter(
    (hit) => !markedClockSpans.some((span) => hit.start < span.end && span.start < hit.end),
  );

  const signalCount = durationHits.length + markedClocks.length;
  if (signalCount === 0) {
    if (
      /学到|学习到|上到|结束|截止|为止|到\s*(?:凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|今晚|夜里|夜间)?$/u.test(
        normalized,
      )
    ) {
      return clarify(MESSAGE_TIME_HINT);
    }
    return invalid(MESSAGE_NO_TIME);
  }
  if (signalCount > 1) return clarify(MESSAGE_CONFLICT);

  const durationHit = durationHits[0];
  if (durationHit) {
    if (durationHit.minutes === null) {
      return clarify(
        "这句话里的数字无法可靠读成整分钟，请改用阿拉伯数字重说一次，例如“今晚只有 20 分钟”。",
      );
    }
    if (Math.abs(durationHit.minutes - Math.round(durationHit.minutes)) > 1e-9) {
      return clarify(
        `时长需要落到整分钟，你给出的是 ${durationHit.minutes} 分钟；请改成整数分钟或明确的结束时间。`,
      );
    }
    return formatDurationResult(Math.round(durationHit.minutes));
  }

  const clockToken = markedClocks[0];
  if (!clockToken) return clarify(MESSAGE_TIME_HINT);
  const target = resolveTargetClock(clockToken, nowMs);
  if (!target.ok) return clarify(target.message);
  return {
    kind: "ok",
    minutes: target.minutes,
    summary: `到 ${target.label} 还剩 ${target.minutes} 分钟`,
  };
}
