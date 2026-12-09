import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { uploadNationalMaterial } from "../helpers/national-material";
import { practiceQuestionSchema } from "../../src/domain/practice";
import cases from "../fixtures/eval/material-triplets.json" with { type: "json" };
import type { ReviewExecution } from "../../src/domain/review";
import type { ContentEntry } from "../../src/domain/learning-content";

test("固定三十份材料与三十道练习实际走通生产接口并输出质量明细", async ({ request }) => {
  test.setTimeout(160000);
  const dir = "test-results/national-eval";
  await mkdir(dir, { recursive: true });
  const details: {
    requirement: string;
    variant: string;
    expected: string;
    verdict: "passed" | "failed" | "pending";
    quotes: number;
    unsupported: number;
    elapsedMs: number;
    tokens: number;
  }[] = [];
  for (const [index, example] of cases.entries()) {
    if (index % 3 === 0) {
      const user = { username: "quality_" + randomUUID().slice(0, 8), password: randomUUID() };
      expect((await request.post("/api/auth/register", { data: user })).status()).toBe(201);
      expect((await request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
    }
    for (const variant of ["good", "bad", "paraphrase"] as const) {
      const start = Date.now(),
        value = example[variant];
      const created = await request.post("/api/tasks", {
        data: { name: "国赛合成评测", noticeText: example.requirement },
      });
      expect(created.ok()).toBeTruthy();
      const { task } = await created.json(),
        path = "/api/tasks/" + task.id;
      try {
        await uploadNationalMaterial(request, path, example.kind, value);
        expect((await request.post(path + "/rules")).ok()).toBeTruthy();
        const check = await request.post(path + "/checks");
        expect(check.ok()).toBeTruthy();
        const run: ReviewExecution = (await (await request.get(path + "/checks")).json())
          .executions[0];
        const verdict = run.results.some((r) => r.verdict === "failed")
          ? "failed"
          : run.results.length && run.results.every((r) => r.verdict === "passed")
            ? "passed"
            : "pending";
        const materialState = await (await request.get(path)).json();
        let unsupported = 0,
          quotes = 0;
        for (const item of run.results)
          for (const citation of item.evidence) {
            if (citation.segmentIndex === undefined) continue;
            quotes++;
            const file = materialState.task.materials.find(
              (m: { id: string }) => m.id === citation.materialId,
            );
            if (
              !file ||
              file.version !== citation.materialVersion ||
              !file.segments[citation.segmentIndex]?.text.includes(citation.quotedText)
            )
              unsupported++;
          }
        details.push({
          requirement: example.requirement,
          variant,
          expected: variant === "bad" ? "failed" : "passed",
          verdict,
          quotes,
          unsupported,
          elapsedMs: Date.now() - start,
          tokens: 0,
        });
      } finally {
        await request.delete(path);
      }
    }
  }
  await writeFile(dir + "/material-triplets.json", JSON.stringify(details, null, 2));
  const practice: {
    id: string;
    stem: string;
    answer: string[];
    quote: string;
    source: string;
    structure: boolean;
    exact: boolean;
  }[] = [];
  const { resources } = await (await request.get("/api/learning")).json();
  for (const r of resources as ContentEntry[]) {
    if (practice.length >= 30) break;
    if (r.content.kind !== "resource" || r.content.permission === "仅链接") continue;
    const res = await request.post("/api/practice?action=start", {
      data: { resourceId: r.id, count: 10 },
    });
    expect(res.ok()).toBeTruthy();
    const session = await res.json();
    if (!session.items.length) continue;
    const graded = await request.post("/api/practice?action=submit", {
      data: { id: session.id, responses: session.items.map(() => ["示例作答"]) },
    });
    expect(graded.ok()).toBeTruthy();
    for (const raw of (await graded.json()).questions) {
      const { id, ...q } = raw;
      if (practice.length < 30 && !practice.some((p) => p.stem === q.stem))
        practice.push({
          id,
          stem: q.stem,
          answer: q.answers,
          quote: q.quote,
          source: r.content.title,
          structure: practiceQuestionSchema.safeParse(q).success,
          exact: r.version === q.version && r.content.text.includes(q.quote),
        });
    }
  }
  await writeFile(dir + "/practice-quality.json", JSON.stringify(practice, null, 2));
  const missed = details.filter((d) => d.expected === "failed" && d.verdict === "passed").length,
    falsePositives = details.filter(
      (d) => d.expected === "passed" && d.verdict === "failed",
    ).length;
  const lines = [
    "# 材料与练习质量评测",
    "",
    `评测时间：${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium" }).format(new Date())} (Asia/Shanghai)`,
    "模型：模拟模式；真实模型：未运行（DECISIONS.md 当前未授权）",
    `样本数：材料 ${details.length} 份（10项要求×3种变体），练习 ${practice.length} 道；外部模型调用 0 次，token 0，费用 0 元，接口失败 0 次。`,
    "",
    "模拟模式运行实际上传、解析、规则和检查接口。每条要求有符合要求、埋错和变体三份合成材料。数量与文件属性用等价边界样例，文本要求用改写句。",
    "",
    "|要求|符合要求|埋错|变体|",
    "|---|---|---|---|",
    ...cases.map(
      (c) =>
        "|" +
        c.requirement +
        "|" +
        details
          .filter((d) => d.requirement === c.requirement)
          .map((d) => ({ passed: "通过", failed: "未通过", pending: "待核对" })[d.verdict])
          .join("|") +
        "|",
    ),
    "",
    `共 ${details.length} 份。埋错却通过 ${missed}/10，合格却判失败 ${falsePositives}/20，待核对 ${details.filter((d) => d.verdict === "pending").length}/30。可定位段落引文 ${details.reduce((n, d) => n + d.quotes, 0)} 条，其中未逐字命中 ${details.reduce((n, d) => n + d.unsupported, 0)} 条。合计接口时间 ${details.reduce((n, d) => n + d.elapsedMs, 0)} ms。`,
    "",
    `实际生成的不同题干 ${practice.length} 道，结构通过 ${practice.filter((q) => q.structure).length} 道，引文逐字命中 ${practice.filter((q) => q.exact).length} 道。`,
    "直接输入模型基线与真实模型效果未测；未将模拟结果代替真实模型结果。",
    "",
    "## 请人工抽检的十道题",
    "",
    "检查每题的知识点、题干、答案与引文，记录是否正确。人工结果待填写。",
    "",
    ...practice
      .slice(0, 10)
      .map((q, i) => `${i + 1}. ${q.stem} 参考答案：${q.answer.join("、")}。原文：${q.quote}`),
    "",
  ];
  const reportPath = process.env.NATIONAL_EVAL_REPORT_PATH || "docs/national-quality-evaluation.md";
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, lines.join("\n"));
  expect(practice).toHaveLength(30);
  expect(practice.every((p) => p.exact && p.structure)).toBeTruthy();
  expect(details).toHaveLength(30);
  expect(missed).toBe(0);
  expect(falsePositives).toBe(0);
  expect(details.every((row) => row.unsupported === 0)).toBeTruthy();
});
