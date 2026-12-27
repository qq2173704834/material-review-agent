import assert from "node:assert/strict";
import test from "node:test";
import {
  TODAY_INTENT_MAX_CHARACTERS,
  TODAY_INTENT_MAX_MINUTES,
  TODAY_INTENT_MIN_MINUTES,
  parseTodayIntent,
  shanghaiDateKey,
} from "../../src/lib/today-intent.ts";

const EVENING = "2026-12-26T20:00:00+08:00";

function expectOk(text, nowIso = EVENING) {
  const result = parseTodayIntent(text, nowIso);
  assert.equal(result.kind, "ok", `${text} => ${JSON.stringify(result)}`);
  return result;
}

function expectClarify(text, nowIso = EVENING, fragment) {
  const result = parseTodayIntent(text, nowIso);
  assert.equal(result.kind, "clarify", `${text} => ${JSON.stringify(result)}`);
  assert.ok(result.message.length > 0);
  if (fragment) assert.match(result.message, fragment, `${text} => ${result.message}`);
  return result;
}

function expectInvalid(text, nowIso = EVENING, fragment) {
  const result = parseTodayIntent(text, nowIso);
  assert.equal(result.kind, "invalid", `${text} => ${JSON.stringify(result)}`);
  assert.ok(result.message.length > 0);
  if (fragment) assert.match(result.message, fragment, `${text} => ${result.message}`);
  return result;
}

test("任务卡指定语句：明确时长与结束时间", () => {
  assert.deepEqual(parseTodayIntent("今晚只有20分钟", EVENING), {
    kind: "ok",
    minutes: 20,
    summary: "本次可用 20 分钟",
  });
  assert.equal(expectOk("今晚只有 20 分钟").minutes, 20);
  assert.equal(expectOk("半小时").minutes, 30);
  assert.equal(expectOk("一个半小时").minutes, 90);
  assert.equal(expectOk("1小时15分钟").minutes, 75);
  assert.equal(expectOk("二十五分钟").minutes, 25);
  assert.equal(expectOk("２０分钟").minutes, 20);
  assert.equal(expectOk("今天可以学习一个半小时").minutes, 90);
  const tonight = expectOk("学到今晚九点半");
  assert.equal(tonight.minutes, 90);
  assert.equal(tonight.summary, "到 21:30 还剩 90 分钟");
  const evening = expectOk("我准备学到晚上九点半");
  assert.equal(evening.minutes, 90);
  assert.equal(evening.summary, "到 21:30 还剩 90 分钟");
  const colon = expectOk("学到21:30");
  assert.equal(colon.minutes, 90);
  assert.equal(colon.summary, "到 21:30 还剩 90 分钟");
  assert.equal(expectOk("学到 21：30").minutes, 90);
});

test("多种中文/阿拉伯时长写法换算为整分钟", () => {
  const cases = [
    ["半个小时", 30],
    ["半个小时", 30],
    ["半小时", 30],
    ["一刻钟", 15],
    ["一个钟头", 60],
    ["两小时", 120],
    ["两个小时", 120],
    ["两个小时", 120],
    ["两小时半", 150],
    ["两个半小时", 150],
    ["一个小时", 60],
    ["三小时", 180],
    ["一小时十五分钟", 75],
    ["一小时十五分", 75],
    ["三十分钟", 30],
    ["四十五分钟", 45],
    ["十分钟", 10],
    ["两分钟", 2],
    ["一百二十分钟", 120],
    ["一百零五分钟", 105],
    ["1小时15分", 75],
    ["2小时30分钟", 150],
    ["1.5小时", 90],
    ["0.5小时", 30],
    ["１小时１５分钟", 75],
    ["１２小时", 720],
    ["12个小时", 720],
    ["十二小时", 720],
    ["今晚最多20分钟", 20],
    ["最多30分钟", 30],
    ["不超过30分钟", 30],
    ["30分钟以内", 30],
    ["今晚只有20分钟，时间比较紧", 20],
    ["从现在开始学20分钟", 20],
  ];
  for (const [text, minutes] of cases) {
    const result = expectOk(text);
    assert.equal(result.minutes, minutes, text);
    assert.equal(result.summary, `本次可用 ${minutes} 分钟`, text);
    assert.equal(parseTodayIntent(text, EVENING).kind, "ok", text);
    assert.deepEqual(parseTodayIntent(text, EVENING), parseTodayIntent(text, EVENING));
  }
});

test("时长值域 1–720：边界、零、负数、小数与超上限", () => {
  assert.equal(TODAY_INTENT_MIN_MINUTES, 1);
  assert.equal(TODAY_INTENT_MAX_MINUTES, 720);
  assert.equal(expectOk("1分钟").minutes, 1);
  assert.equal(expectOk("一分钟").minutes, 1);
  assert.equal(expectOk("720分钟").minutes, 720);
  assert.equal(expectOk("七百二十分钟").minutes, 720);
  assert.equal(expectOk("0.5小时").minutes, 30);

  expectClarify("0分钟", EVENING, /至少 1 分钟/);
  expectClarify("零分钟", EVENING, /至少 1 分钟/);
  expectClarify("721分钟", EVENING, /最多 720 分钟.*721 分钟/);
  expectClarify("十三小时", EVENING, /最多 720 分钟.*780 分钟/);
  expectClarify("十二小时一分钟", EVENING, /721 分钟/);
  expectClarify("一千分钟", EVENING, /720/);
  expectClarify("-20分钟", EVENING, /不能是负数/);
  expectClarify("－20分钟", EVENING, /不能是负数/);
  expectClarify("今晚-20分钟", EVENING, /不能是负数/);
  expectClarify("负20分钟", EVENING, /不能是负数/);
  expectClarify("负二十分钟", EVENING, /不能是负数/);
  expectClarify("20.5分钟", EVENING, /整分钟.*20\.5 分钟/);
  expectClarify("1.33小时", EVENING, /整分钟.*79\.8 分钟/);
  expectClarify("一百二十小时", EVENING, /720/);
});

test("结束时间：中文时段、钟点写法与 24 小时制", () => {
  const cases = [
    ["学到晚上9点", 60, "21:00"],
    ["学到晚上九点十五分", 75, "21:15"],
    ["学到晚上九点零五分", 65, "21:05"],
    ["学到晚上九点零五", 65, "21:05"],
    ["学到晚上九点十五", 75, "21:15"],
    ["学到晚上九点一刻", 75, "21:15"],
    ["学到晚上九点三刻", 105, "21:45"],
    ["学到晚上九点整", 60, "21:00"],
    ["学到21点", 60, "21:00"],
    ["学到21点30分", 90, "21:30"],
    ["学到21点30", 90, "21:30"],
    ["今晚九点半结束", 90, "21:30"],
    ["学到21:30为止", 90, "21:30"],
    ["21:30结束", 90, "21:30"],
    ["学到晚上十二点", 240, "24:00"],
    ["学到24:00", 240, "24:00"],
    ["学到22:15", 135, "22:15"],
  ];
  for (const [text, minutes, label] of cases) {
    const result = expectOk(text);
    assert.equal(result.minutes, minutes, text);
    assert.equal(result.summary, `到 ${label} 还剩 ${minutes} 分钟`, text);
  }
  assert.equal(expectOk("学到下午三点", "2026-12-26T13:00:00+08:00").minutes, 120);
  assert.equal(expectOk("学到傍晚6点", "2026-12-26T17:00:00+08:00").minutes, 60);
  assert.equal(expectOk("学到中午1点", "2026-12-26T12:00:00+08:00").minutes, 60);
  assert.equal(expectOk("学到上午九点", "2026-12-26T08:00:00+08:00").minutes, 60);
  assert.equal(expectOk("学到早上8点半", "2026-12-26T08:00:00+08:00").minutes, 30);
  assert.equal(expectOk("学到09:30", "2026-12-26T08:00:00+08:00").minutes, 90);
  assert.equal(expectOk("学到0:30", "2026-12-26T00:00:00+08:00").minutes, 30);
});

test("临界时间：剩余整分钟向下取整、刚好到点、已过时点不推次日", () => {
  const at = (iso) => expectOk("学到21:30", iso);
  assert.equal(at("2026-12-26T20:00:00+08:00").minutes, 90);
  assert.equal(at("2026-12-26T20:00:30+08:00").minutes, 89);
  assert.equal(at("2026-12-26T20:00:59+08:00").minutes, 89);
  assert.equal(at("2026-12-26T19:59:59+08:00").minutes, 90);
  assert.equal(at("2026-12-26T21:29:00+08:00").minutes, 1);
  expectClarify("学到21:30", "2026-12-26T21:29:59+08:00", /不足 1 分钟/);
  expectClarify("学到21:30", "2026-12-26T21:29:30+08:00", /不足 1 分钟/);
  expectClarify("学到21:30", "2026-12-26T21:30:00+08:00", /不会自动顺延到明天/);
  expectClarify("学到21:30", "2026-12-26T21:31:00+08:00", /不会自动顺延到明天/);
  expectClarify("学到21:30", "2026-12-26T23:59:00+08:00", /不会自动顺延到明天/);
  expectClarify("学到09:30", EVENING, /今天 09:30 已经过去/);
  expectClarify("学到13:00", EVENING, /今天 13:00 已经过去/);
  expectClarify("学到中午12点", "2026-12-26T23:59:00+08:00", /已经过去/);

  // 时长上限 720：刚好 720 可用，超过需澄清。
  assert.equal(at("2026-12-26T09:30:00+08:00").minutes, 720);
  assert.equal(at("2026-12-26T09:29:59+08:00").minutes, 720);
  expectClarify("学到21:30", "2026-12-26T09:29:00+08:00", /721 分钟.*720/);
  expectClarify("学到21:30", "2026-12-26T09:00:00+08:00", /750 分钟.*720/);
});

test("上海时区：UTC 与 +08:00 输入换算一致，跨日按上海日期", () => {
  assert.equal(expectOk("学到21:30", "2026-12-26T12:00:00Z").minutes, 90);
  assert.equal(expectOk("学到21:30", "2026-12-26T20:00:00+08:00").minutes, 90);
  // UTC 04:00 是上海 12:00，到 21:30 还有 570 分钟；到 13:30 才是 90 分钟。
  assert.equal(expectOk("学到21:30", "2026-12-26T04:00:00Z").minutes, 570);
  assert.equal(expectOk("学到13:30", "2026-12-26T04:00:00Z").minutes, 90);
  assert.equal(shanghaiDateKey("2026-12-26T15:59:59Z"), "2026-12-26");
  assert.equal(shanghaiDateKey("2026-12-26T16:00:00Z"), "2026-12-27");
  assert.equal(shanghaiDateKey("2026-12-26T00:00:00+08:00"), "2026-12-26");
  assert.equal(shanghaiDateKey("not-a-date"), "");
  // 上海时间已过午夜（UTC 仍是 26 日），"今晚"指上海的 27 日。
  expectClarify("学到今晚九点半", "2026-12-26T16:30:00Z", /1260 分钟.*720/);
  assert.equal(expectOk("今晚只有20分钟", "2026-12-26T16:30:00Z").minutes, 20);
});

test("歧义与澄清：不明确时段、冲突时长、范围、开始时间、多目标、超出范围", () => {
  expectClarify("学到九点半", EVENING, /没有说明上午还是晚上/);
  expectClarify("学到9:30", EVENING, /没有说明上午还是晚上/);
  expectClarify("学到9点", EVENING, /没有说明上午还是晚上/);
  expectClarify("学到九点十五", EVENING, /没有说明上午还是晚上/);
  expectClarify("我准备学到9点", EVENING, /没有说明上午还是晚上/);
  expectClarify("学到晚上", EVENING, /具体的结束时间/);
  expectClarify("学到", EVENING, /具体的结束时间/);
  expectInvalid("21:30", EVENING, /没有识别到可用时间/);
  expectInvalid("九点半", EVENING, /没有识别到可用时间/);
  expectClarify("学到25:99", EVENING, /不是有效的钟点时间/);
  expectClarify("学到9:75", EVENING, /不是有效的钟点时间/);
  expectClarify("学到9点60分", EVENING, /不是有效的钟点时间/);
  expectClarify("学到晚上21点", EVENING, /同时用了时段词和 24 小时制/);
  expectClarify("学到晚上12点半", EVENING, /接近次日/);
  expectClarify("学到晚上0点", EVENING, /时段和钟点对不上/);
  expectClarify("学到零点", EVENING, /今天 00:00 已经过去/);

  expectClarify("20分钟或者30分钟", EVENING);
  expectClarify("20-30分钟", EVENING, /范围/);
  expectClarify("二十到三十分钟", EVENING, /范围/);
  expectClarify("半小时到一小时", EVENING);
  expectClarify("20分钟-30分钟", EVENING, /多个时长/);
  expectClarify("20分钟+30分钟", EVENING, /多个时长/);
  expectClarify("今晚20分钟，学到九点半", EVENING, /同时出现了多个时长或/);
  expectClarify("先学20分钟再学30分钟", EVENING);
  expectClarify("从8点学到9点半", EVENING, /开始时间/);
  expectClarify("从21点开始学到22点", EVENING, /开始时间/);
  expectClarify("9点半开始学到10点半", EVENING, /开始时间/);
  expectClarify("英语和数学各30分钟", EVENING, /多个目标/);
  expectClarify("今晚同时准备英语和数学，只有40分钟", EVENING, /多个目标/);
  expectClarify("英语和数学，今晚只有40分钟", EVENING, /多个目标/);
  expectClarify("20分钟左右", EVENING, /不够确定/);
  expectClarify("大概20分钟", EVENING, /不够确定/);
  expectClarify("差不多半小时", EVENING, /不够确定/);
  expectClarify("将近一小时", EVENING, /不够确定/);
  expectClarify("至少20分钟", EVENING, /不够确定/);
  expectClarify("不到20分钟", EVENING, /不够确定/);
  expectClarify("不只20分钟", EVENING, /不够确定/);
  expectClarify("20多分钟", EVENING, /不够确定/);
  expectClarify("一会", EVENING, /不够确定/);
  expectClarify("一会儿", EVENING, /不够确定/);
});

test("额外要求与否定：不能静默丢条件或把否定当可用时间", () => {
  expectClarify("别排听力", EVENING, /额外要求/);
  expectClarify("别排听力，只有20分钟", EVENING, /额外要求/);
  expectClarify("今晚只有20分钟，别排听力", EVENING, /额外要求/);
  expectClarify("不要安排阅读", EVENING, /额外要求/);
  expectClarify("不要安排阅读，只有30分钟", EVENING, /额外要求/);
  expectClarify("只排复习", EVENING, /额外要求/);
  expectClarify("只排听力，20分钟", EVENING, /额外要求/);
  expectClarify("优先复习，30分钟", EVENING, /额外要求/);
  expectClarify("除了听力其他都行，20分钟", EVENING, /额外要求/);
  expectClarify("先把阅读做完再学20分钟", EVENING, /额外要求/);
  expectClarify("把听力去掉，20分钟", EVENING, /额外要求/);

  expectClarify("今晚不学了", EVENING, /否定/);
  expectClarify("今天学不了", EVENING, /否定/);
  expectClarify("今晚不安排", EVENING, /否定/);
  expectClarify("今晚不想学", EVENING, /否定/);
  expectClarify("没时间", EVENING, /否定/);
  expectClarify("今晚没空", EVENING, /否定/);
  expectClarify("没有时间，学30分钟", EVENING, /否定/);
  expectClarify("没有20分钟", EVENING, /否定/);
  expectClarify("没20分钟", EVENING, /否定/);
  expectClarify("不是20分钟", EVENING, /否定/);
  expectClarify("今晚不用学了", EVENING);
});

test("拒绝长期安排、已学习时长、考试倒计时与题量", () => {
  for (const text of [
    "每天20分钟",
    "每日半小时",
    "每周三小时",
    "每晚20分钟",
    "每晚学20分钟",
    "平时只有20分钟",
    "一周三次",
    "这周只有20分钟",
    "下周每天半小时",
    "每次20分钟",
  ]) {
    expectClarify(text, EVENING, /长期|重复/);
  }
  for (const text of [
    "已经学了30分钟",
    "已学习40分钟",
    "刚学完1小时",
    "才做了20分钟",
    "今天学习了一小时",
    "学了半小时",
    "做题用了20分钟",
    "我用了半小时",
    "花了30分钟",
    "已经过去20分钟",
    "背了20分钟单词",
  ]) {
    expectClarify(text, EVENING, /已经用掉的时间/);
  }
  // “已经可以学30分钟”是本次可用时间，不是已用时。
  assert.equal(expectOk("已经可以学30分钟").minutes, 30);

  for (const text of [
    "距离考试还有20分钟",
    "离考试只有半小时",
    "还有20天考试",
    "还有两周考试",
    "30天后考试",
    "考前30分钟",
    "倒计时20天",
    "考试倒计时",
    "还有20分钟就考试了",
    "离四六级还有一小时",
  ]) {
    expectClarify(text, EVENING, /倒计时|日期/);
  }

  for (const text of [
    "再做20道题",
    "刷30题",
    "背两篇阅读",
    "看20页",
    "背50个单词",
    "再背一遍",
    "今天做了20道题",
  ]) {
    expectClarify(text, EVENING, /题量|数量/);
  }
});

test("空输入、无时间信息、非字符串、输入过长与当前时间无效", () => {
  expectInvalid("", EVENING, /请先说说/);
  expectInvalid("   ", EVENING, /请先说说/);
  expectInvalid(null, EVENING, /请先说说/);
  expectInvalid(undefined, EVENING, /请先说说/);
  expectInvalid(123, EVENING, /请先说说/);
  expectInvalid("。，！", EVENING, /没有识别到可用时间/);
  expectInvalid("帮我看看今天", EVENING, /没有识别到可用时间/);
  expectInvalid("今晚只有20分", EVENING, /没有识别到可用时间/);
  expectInvalid("今晚只有20分钟", "not-a-date", /当前时间无效/);
  expectInvalid("学到21:30", "", /当前时间无效/);
  expectInvalid("今晚只有20分钟", "2026-13-99T00:00:00+08:00", /当前时间无效/);

  assert.equal(TODAY_INTENT_MAX_CHARACTERS, 80);
  expectClarify("今".repeat(TODAY_INTENT_MAX_CHARACTERS + 1) + "20分钟", EVENING, /这句话太长/);
  expectClarify("a".repeat(TODAY_INTENT_MAX_CHARACTERS * 2), EVENING, /这句话太长/);
  expectClarify(
    `${"今".repeat(TODAY_INTENT_MAX_CHARACTERS - 5)}只有20分钟`,
    EVENING,
    /这句话太长|没有识别/,
  );
});

test("固定种子组合：随机钟点与随机分钟与手算一致", () => {
  const random = mulberry32(0xc2a11);
  const pad = (value) => String(value).padStart(2, "0");
  for (let round = 0; round < 300; round += 1) {
    const hour = 13 + Math.floor(random() * 11);
    const minute = Math.floor(random() * 60);
    const nowHour = Math.floor(random() * 24);
    const nowMinute = Math.floor(random() * 60);
    const nowSecond = Math.floor(random() * 60);
    const nowIso = `2026-12-26T${pad(nowHour)}:${pad(nowMinute)}:${pad(nowSecond)}+08:00`;
    const nowMs = Date.parse(nowIso);
    const targetMs = Date.parse(`2026-12-26T${pad(hour)}:${pad(minute)}:00+08:00`);
    const expected = Math.floor((targetMs - nowMs) / 60000);
    const result = parseTodayIntent(`学到${hour}:${pad(minute)}`, nowIso);
    if (expected >= 1 && expected <= 720) {
      assert.equal(result.kind, "ok", `${nowIso} -> ${hour}:${pad(minute)}`);
      assert.equal(result.minutes, expected);
      assert.equal(result.summary, `到 ${pad(hour)}:${pad(minute)} 还剩 ${expected} 分钟`);
    } else {
      assert.equal(result.kind, "clarify", `${nowIso} -> ${hour}:${pad(minute)} (${expected})`);
      assert.ok(result.message.length > 0);
    }

    const duration = 1 + Math.floor(random() * 720);
    assert.equal(parseTodayIntent(`${duration}分钟`, nowIso).minutes, duration);
    const chinese = parseChineseLiteral(duration);
    if (chinese) {
      const byChinese = parseTodayIntent(`${chinese}分钟`, nowIso);
      assert.equal(byChinese.kind, "ok", `${chinese}分钟 => ${JSON.stringify(byChinese)}`);
      assert.equal(byChinese.minutes, duration, chinese);
    }
  }
});

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function parseChineseLiteral(value) {
  const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (value <= 0 || value > 720) return null;
  if (value < 10) return digits[value];
  if (value < 20) return `十${value % 10 === 0 ? "" : digits[value % 10]}`;
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    return `${digits[tens]}十${ones === 0 ? "" : digits[ones]}`;
  }
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const restText = rest === 0 ? "" : rest < 10 ? `零${digits[rest]}` : parseChineseLiteral(rest);
  return `${digits[hundreds]}百${restText}`;
}
