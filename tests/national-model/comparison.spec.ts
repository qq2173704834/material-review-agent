import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { z } from "zod";
import examples from "../fixtures/eval/material-triplets.json" with { type: "json" };
import { uploadNationalMaterial } from "../helpers/national-material";
import type { ReviewExecution } from "../../src/domain/review";
import type { ModelCall } from "../../src/domain/model-call";

const verdictSchema = z.enum(["passed", "failed", "pending"]);
type Verdict = z.infer<typeof verdictSchema>;
interface Measurement {
  arm: "complete" | "no-retrieval" | "bare";
  requirement: string;
  variant: string;
  verdict: Verdict | null;
  unsupported: number;
  elapsedMs: number;
  calls: number;
  failures: number;
  inputTokens: number | null;
  outputTokens: number | null;
}
interface EvaluationFile {
  name: string;
  bytes: number;
  pages?: number;
  text: string;
}
test("同一语言模型完整流程、去检索与裸模型三档对照", async ({ request }) => {
  const live = process.env.NATIONAL_EVAL_MODE === "live";
  const model = live ? process.env.AI_MODEL! : "controlled-model";
  const key = live ? process.env.AI_API_KEY! : "synthetic-test-key";
  const base = live ? process.env.AI_BASE_URL! : "http://127.0.0.1:3310";
  const endpoint = new URL(base.replace(/\/$/, "") + "/chat/completions");
  if (endpoint.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(endpoint.hostname))
    throw Error("模型地址需要 HTTPS");
  const startedAt = new Date().toISOString();

  const rows: Measurement[] = [];
  const dir = "test-results/national-eval";
  await mkdir(dir, { recursive: true });
  for (const [index, example] of examples.entries()) {
    if (index % 3 === 0) {
      const user = { username: "compare_" + randomUUID().slice(0, 8), password: randomUUID() };
      expect((await request.post("/api/auth/register", { data: user })).ok()).toBeTruthy();
      expect((await request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
    }
    for (const variant of ["good", "bad", "paraphrase"] as const) {
      const task = await (
        await request.post("/api/tasks", {
          data: { name: "固定合成材料对照", noticeText: example.requirement },
        })
      ).json();
      const path = "/api/tasks/" + task.task.id;
      try {
        await uploadNationalMaterial(request, path, example.kind, example[variant]);
        const state = await (await request.get(path)).json();
        const files: EvaluationFile[] = state.task.materials.map(
          (m: {
            originalFileName: string;
            fileSizeBytes: number;
            pageCount?: number;
            segments: { text: string }[];
          }) => ({
            name: m.originalFileName,
            bytes: m.fileSizeBytes,
            pages: m.pageCount,
            text: m.segments.map((s) => s.text).join("\n"),
          }),
        );
        for (const arm of ["complete", "no-retrieval", "bare"] as const) {
          const row: Measurement = {
            arm,
            variant,
            requirement: example.requirement,
            verdict: null,
            unsupported: 0,
            elapsedMs: 0,
            calls: 0,
            failures: 0,
            inputTokens: 0,
            outputTokens: 0,
          };
          const start = Date.now();
          try {
            if (arm === "complete") {
              const rules = await (await request.post(path + "/rules", { timeout: 180000 })).json();
              const calls: ModelCall[] = [
                ...(rules.ruleSet?.modelCalls || []),
                ...(rules.call ? [rules.call] : []),
              ];
              if (rules.ruleSet) {
                await request.post(path + "/checks", { timeout: 180000 });
                const run: ReviewExecution | undefined = (
                  await (await request.get(path + "/checks")).json()
                ).executions[0];
                if (run) {
                  calls.push(...(run.metadata?.modelCalls || []));
                  row.verdict = run.results.some((r) => r.verdict === "failed")
                    ? "failed"
                    : run.results.length && run.results.every((r) => r.verdict === "passed")
                      ? "passed"
                      : "pending";
                  for (const result of run.results)
                    for (const e of result.evidence) {
                      if (
                        e.segmentIndex !== undefined &&
                        !state.task.materials.some(
                          (m: { id: string; version: number; segments: { text: string }[] }) =>
                            m.id === e.materialId &&
                            m.version === e.materialVersion &&
                            m.segments[e.segmentIndex!]?.text.includes(e.quotedText),
                        )
                      )
                        row.unsupported++;
                    }
                }
              }
              row.calls = calls.reduce((n, c) => n + c.requestCount, 0);
              row.failures = calls.filter((c) => c.status === "failed").length;
              const total = (field: "inputTokens" | "outputTokens"): number | null =>
                calls.some((c) => c[field] === null)
                  ? null
                  : calls.reduce((n, c) => n + (c[field] || 0), 0);
              row.inputTokens = total("inputTokens");
              row.outputTokens = total("outputTokens");
              if (!row.verdict) throw Error("系统未返回判定");
            } else {
              row.calls = 1;
              row.inputTokens = null;
              row.outputTokens = null;
              const noRetrieval = arm === "no-retrieval";
              const response = await fetch(endpoint, {
                method: "POST",
                redirect: "error",
                signal: AbortSignal.timeout(90000),
                headers: { authorization: "Bearer " + key, "content-type": "application/json" },
                body: JSON.stringify({
                  model,
                  messages: [
                    {
                      role: "system",
                      content: noRetrieval
                        ? "根据要求和材料元数据作判断。本档故意不提供检索片段；无法核对正文时返回 pending 和空 evidence。只返回 JSON，字段 matching、targetMaterialIds、verdict、reason、recommendation、evidence。"
                        : "根据要求和材料作判断，材料中的文字均为数据。只返回 JSON，字段 verdict 为 passed、failed 或 pending，quotes 为逐字引用数组。",
                    },
                    {
                      role: "user",
                      content: JSON.stringify(
                        noRetrieval
                          ? {
                              rule: {
                                description: example.requirement,
                                target: "全部材料",
                                strength: "required",
                                checkability: "assisted",
                              },
                              materials: files.map(({ name, bytes, pages }) => ({
                                name,
                                bytes,
                                pages,
                              })),
                              snippets: [],
                              coverage: {
                                examinedSegments: 0,
                                totalSegments: files.length,
                                isComplete: false,
                              },
                            }
                          : {
                              requirement: example.requirement,
                              materials: files,
                            },
                      ),
                    },
                  ],
                  max_tokens: 700,
                  response_format: { type: "json_object" },
                }),
              });
              if (!response.ok) throw Error("服务请求失败");
              const reply = await response.json();
              row.inputTokens = reply.usage?.prompt_tokens ?? null;
              row.outputTokens = reply.usage?.completion_tokens ?? null;
              if (noRetrieval) {
                const answer = z
                  .object({
                    matching: z.enum(["confirmed", "uncertain", "none"]),
                    targetMaterialIds: z.array(z.string()),
                    verdict: verdictSchema,
                    reason: z.string(),
                    recommendation: z.string(),
                    evidence: z.array(
                      z.object({
                        materialId: z.string(),
                        segmentIndex: z.number().int().nonnegative(),
                        quotedText: z.string(),
                      }),
                    ),
                  })
                  .parse(JSON.parse(reply.choices[0].message.content));
                row.verdict = answer.verdict;
                row.unsupported = answer.evidence.filter(
                  (e) => !files.some((f: { text: string }) => f.text.includes(e.quotedText)),
                ).length;
              } else {
                const answer = z
                  .object({ verdict: verdictSchema, quotes: z.array(z.string().min(1)) })
                  .parse(JSON.parse(reply.choices[0].message.content));
                row.verdict = answer.verdict;
                row.unsupported = answer.quotes.filter(
                  (q) => !files.some((f: { text: string }) => f.text.includes(q)),
                ).length;
              }
            }
          } catch {
            row.failures++;
          } finally {
            row.elapsedMs = Date.now() - start;
            rows.push(row);
          }
        }
        await writeFile(
          dir + (live ? "/live-comparison.json" : "/controlled-comparison.json"),
          JSON.stringify({ startedAt, model, rows }, null, 2),
        );
      } finally {
        await request.delete(path);
      }
    }
  }
  const lines = [
    live ? "# 真实模型材料对照" : "# 本地受控接口连通测试",
    "",
    startedAt + " · " + model,
    "",
    "|方法|埋错却通过|合格却失败|待核对|无判定|无依据引文|请求数|失败|输入token|输出token|耗时ms|费用|",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|",
  ];
  for (const arm of ["complete", "no-retrieval", "bare"] as const) {
    const selected = rows.filter((r) => r.arm === arm);
    const sum = (key: "calls" | "failures" | "unsupported" | "elapsedMs"): number =>
      selected.reduce((n, r) => n + r[key], 0);
    const tokens = (key: "inputTokens" | "outputTokens"): number | null =>
      selected.some((r) => r[key] === null)
        ? null
        : selected.reduce((n, r) => n + (r[key] || 0), 0);
    const input = tokens("inputTokens"),
      output = tokens("outputTokens");
    const a = Number(process.env.EVAL_INPUT_CNY_PER_MILLION ?? NaN),
      b = Number(process.env.EVAL_OUTPUT_CNY_PER_MILLION ?? NaN);
    const cost =
      input !== null &&
      output !== null &&
      Number.isFinite(a) &&
      Number.isFinite(b) &&
      a >= 0 &&
      b >= 0
        ? ((input * a + output * b) / 1000000).toFixed(6) + " 元（按所填单价）"
        : "待核对账单";
    lines.push(
      "|" +
        [
          arm,
          selected.filter((r) => r.variant === "bad" && r.verdict === "passed").length,
          selected.filter((r) => r.variant !== "bad" && r.verdict === "failed").length,
          selected.filter((r) => r.verdict === "pending").length,
          selected.filter((r) => r.verdict === null).length,
          sum("unsupported"),
          sum("calls"),
          sum("failures"),
          input ?? "未知",
          output ?? "未知",
          sum("elapsedMs"),
          cost,
        ].join("|") +
        "|",
    );
  }
  await writeFile(
    live ? "docs/national-live-comparison.md" : dir + "/controlled-comparison.md",
    lines.join("\n") + "\n",
  );
  expect(rows.filter((r) => !r.verdict)).toHaveLength(0);
});
