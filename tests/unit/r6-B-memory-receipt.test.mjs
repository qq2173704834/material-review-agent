import assert from "node:assert/strict";
import test from "node:test";
import { buildMemoryReceipt } from "../../src/components/partner-memory/memory-receipt.ts";

const GOAL = "g1000000-1000-4000-8000-000000000001";
const ITEM = {
  id: "a2000000-1000-4000-8000-000000000001",
  goalId: GOAL,
  kind: "teaching",
  text: "先给提示，再讲答案",
  version: 1,
  updatedAt: "2026-12-25T10:00:00+08:00",
};

test("r6-B 新增成功回执包含内容、范围与单独授权边界", () => {
  const receipt = buildMemoryReceipt(
    { method: "POST", goalId: GOAL, kind: "teaching", text: ITEM.text },
    ITEM,
    "小鲸鱼",
  );
  assert.equal(receipt?.changedId, ITEM.id);
  assert.match(receipt?.text ?? "", /^小鲸鱼记住了这条偏好/u);
  assert.match(receipt?.text ?? "", /先给提示，再讲答案/u);
  assert.match(receipt?.text ?? "", /仅当前目标有效/u);
  assert.match(receipt?.text ?? "", /单独授权/u);
});

test("r6-B 修改与全部目标范围回执", () => {
  const globalItem = { ...ITEM, goalId: null, text: "每次专注 25 分钟" };
  const receipt = buildMemoryReceipt(
    { method: "PATCH", item: ITEM, text: globalItem.text },
    globalItem,
    "阿屿",
  );
  assert.equal(receipt?.changedId, globalItem.id);
  assert.match(receipt?.text ?? "", /已更新这条记忆/u);
  assert.match(receipt?.text ?? "", /适用于全部目标/u);
});

test("r6-B 忘记回执不触发瓶口动效且保留原始练习记录", () => {
  const receipt = buildMemoryReceipt({ method: "DELETE", item: ITEM }, null, "小鲸鱼");
  assert.equal(receipt?.changedId, null);
  assert.match(receipt?.text ?? "", /已忘记这条偏好/u);
  assert.match(receipt?.text ?? "", /原始练习记录仍保留/u);
});

test("r6-B 未成功不产生回执", () => {
  assert.equal(
    buildMemoryReceipt(
      { method: "POST", goalId: GOAL, kind: "teaching", text: ITEM.text },
      null,
      "小鲸鱼",
    ),
    null,
  );
});
