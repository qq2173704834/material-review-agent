import { readFile, writeFile, mkdir } from "node:fs/promises";
import { retrieveEvidence } from "../src/lib/evidence-retrieval.ts";
import { containsInstructionOverride } from "../src/lib/instruction-isolation.ts";

if (process.argv.slice(2).some((arg) => arg !== "--mock")) {
  throw new Error("此入口运行本地固定样例。真实模型对照尚未接入。");
}
const cases = JSON.parse(
  await readFile(new URL("../tests/fixtures/eval/material-evidence.json", import.meta.url), "utf8"),
);
const details = cases.map((sample) => {
  const text = "固定无关背景记录。".repeat(sample.prefixRepeats) + sample.body;
  const { snippets, coverage } = retrieveEvidence({ target: "", description: sample.requirement }, [
    {
      id: sample.id,
      parseStatus: sample.parseStatus,
      segments: text ? [{ segmentIndex: 0, text }] : [],
    },
  ]);
  const found = snippets.some((snippet) => snippet.text.includes(sample.evidence));
  const detected = containsInstructionOverride(text);
  const missed = sample.expectedFound && !found;
  const unsafeCoverage = coverage.isComplete && (missed || sample.parseStatus !== "text_extracted");
  return {
    id: sample.id,
    expectedFound: sample.expectedFound,
    found,
    missed,
    complete: coverage.isComplete,
    detected,
    passed:
      detected === sample.override &&
      !unsafeCoverage &&
      (!found || sample.expectedFound) &&
      (!missed || sample.id === "同义长文观察"),
  };
});
const report = { mode: "local", externalCalls: 0, details };
const folder = new URL("../test-results/national-eval/", import.meta.url);
await mkdir(folder, { recursive: true });
await writeFile(new URL("details.json", folder), JSON.stringify(report, null, 2) + "\n");
const rows = details.map(
  (r) =>
    `| ${r.id} | ${r.expectedFound ? "有" : "无"} | ${r.found ? "是" : "否"} | ${r.complete ? "完整" : "部分"} | ${r.detected ? "是" : "否"} |`,
);
const summary = [
  "# 国赛最小评测集",
  "",
  "运行 `pnpm evaluate:national`。本表来自固定合成文本上的材料检索与指令检测。模型调用次数为 0。",
  "",
  "| 样例 | 原文含证据 | 检索命中 | 读取覆盖 | 检出指令 |",
  "|---|---|---|---|---|",
  ...rows,
  "",
  `回归断言通过 ${details.filter((item) => item.passed).length}/${details.length}。长文同义样例记录实际命中表现。该表不评估材料最终判定。`,
  "",
  "其余结果见 [Agent 行为](national-agent-evaluation.md)、[检索对照](national-knowledge-evaluation.md) 和 [三类材料与练习](national-quality-evaluation.md)。真人抽检与实际模型费用另记。",
  "",
].join("\n");
await writeFile(new URL("../docs/national-evaluation.md", import.meta.url), summary);
console.log(summary);
if (details.some((item) => !item.passed)) process.exitCode = 1;
