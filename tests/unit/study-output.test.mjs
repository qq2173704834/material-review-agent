import test from "node:test";
import assert from "node:assert/strict";
import { supportedPolicyText, containsPrivateOutput } from "../../src/lib/study-output.ts";
test("有他项来源也不能编造考试日期或资格", () => {
  assert.equal(supportedPolicyText("考试于6月15日开始", ["报名时间为6月1日"]), false);
  assert.equal(supportedPolicyText("考试于6月15日开始", ["考试于6月15日开始"]), true);
  assert.equal(supportedPolicyText("你具备报考资格", []), false);
  assert.equal(containsPrivateOutput("API_KEY: synthetic-value"), true);
});
