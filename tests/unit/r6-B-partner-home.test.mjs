import assert from "node:assert/strict";
import test from "node:test";
import {
  partnerLatestRealMilestone,
  resolvePartnerHomeAction,
} from "../../src/components/partner-hub/partner-hub-view.ts";

const NEXT = {
  title: "换一道「听力 · 转折信号」同主题题",
  reason: "12 月 25 日已到复习时间；来自「听出转折后的决定」，尚未标记掌握。",
  sourceIds: ["session-1", "question-1"],
  href: "/practice?goal=goal-1&retry=abc12345",
};

test("r6-B 可信跟进链接给「再练一道」，缺链接只看「查看依据」", () => {
  assert.deepEqual(resolvePartnerHomeAction(NEXT, true, true), {
    kind: "retry",
    label: "再练一道",
    href: NEXT.href,
  });
  assert.deepEqual(resolvePartnerHomeAction({ ...NEXT, href: null }, false, true), {
    kind: "basis",
    label: "查看依据",
  });
  assert.deepEqual(resolvePartnerHomeAction(NEXT, false, false), {
    kind: "basis",
    label: "查看依据",
  });
});

test("r6-B 无跟进时六级给「开始摸底」，其他目标给「查看画像」", () => {
  assert.deepEqual(resolvePartnerHomeAction(null, false, true), {
    kind: "assessment",
    label: "开始摸底",
  });
  assert.deepEqual(resolvePartnerHomeAction(null, false, false), {
    kind: "portrait",
    label: "查看画像",
  });
});

test("r6-B 仅真实已交卷里程碑可作为最近一次练习", () => {
  const real = { id: "s1", title: "完成「听力」练习 · 3 题", at: 1766000000000, sourceIds: ["s1"] };
  const synthetic = {
    id: "s2",
    title: "合成示例 · 完成一次已交卷练习 · 2 题",
    at: 1767000000000,
    sourceIds: ["s2"],
  };
  assert.equal(partnerLatestRealMilestone([synthetic, real], 3), real);
  assert.equal(partnerLatestRealMilestone([synthetic], 2), null);
  assert.equal(partnerLatestRealMilestone([real], 0), null);
  assert.equal(partnerLatestRealMilestone([], 5), null);
});
