import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { createReviewPdf } from "../helpers/pdf-fixture";

async function registerAndLogin(page: Page, prefix: string): Promise<void> {
  const username = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const password = "BugfixA-Review-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: `A11 ${prefix}` },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", {
    data: { username, password },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(login.status(), await login.text()).toBe(200);
}

interface PartialTask {
  id: string;
  noticeSource: {
    id: string;
    version: number;
    parseStatus: string;
    inputType: string;
    originalText: string;
  };
}

async function createPartialTask(request: APIRequestContext, label: string): Promise<PartialTask> {
  const pdf = createReviewPdf(["scan", "blank"]);
  const response = await request.post("/api/tasks", {
    multipart: {
      sourceFile: { name: `notice-${label}.pdf`, mimeType: "application/pdf", buffer: pdf },
      name: `合成11-${label}`,
      description: "",
      background: JSON.stringify({ projectType: "", projectStage: "", collaborationScope: "unknown" }),
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).task as PartialTask;
}

const visibleHasText = (page: Page, text: string): Promise<boolean> =>
  page.evaluate((needle: string): boolean => document.body.innerText.includes(needle), text);

test("bug-a-11 材料审查：残片不进入要求与规则，手填/补充/换源/克隆/隔离均正确", async ({
  page,
  browser,
}) => {
  await registerAndLogin(page, "A11");
  const task = await createPartialTask(page.request, Date.now().toString(36));
  const rawFirstLine = task.noticeSource.originalText.split("\n")[0] ?? "";
  expect(task.noticeSource.parseStatus).toBe("partial");
  expect(task.noticeSource.inputType).toBe("file");
  expect(rawFirstLine.length).toBeGreaterThan(4);

  // 上传待审材料“橙色封面ZZ”
  const material = await page.request.post(`/api/tasks/${task.id}/materials`, {
    multipart: {
      files: {
        name: "橙色封面ZZ.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("橙色封面ZZ", "utf-8"),
      },
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(material.status(), await material.text()).toBe(201);

  // 0 有效依据时规则提取 422，提示为“没有可用正文”，不是材料串入的证据
  const blocked = await page.request.post(`/api/tasks/${task.id}/rules?mode=mock`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(blocked.status()).toBe(422);
  expect((await blocked.json()).error).toContain("当前来源没有可用于规则提取的正文");

  await page.goto(`/tasks/${task.id}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("0 份可用审查依据 · 1 份材料")).toBeVisible();
  await expect(page.getByTestId("requirement-basis-empty").first()).toBeVisible();
  await expect(page.getByText("还没有可用的检查要求").first()).toBeVisible();
  await expect(page.locator("#notice-text")).toHaveCount(0);
  // 残片不在默认可见区域出现，也不填入任何要求输入
  expect(await visibleHasText(page, rawFirstLine)).toBe(false);
  // 待审材料名称只在材料列表出现，不存在于任何要求输入中
  expect(await page.locator("#notice-text").count()).toBe(0);

  // 展开“查看识别结果”才看到残片，点击确认后才进入可编辑要求
  const previewSummary = page
    .locator('[data-testid="recognized-text-preview"] summary')
    .first();
  await expect(previewSummary).toContainText("查看识别结果");
  await expect(page.locator('[data-testid="recognized-text-preview"] pre').first()).not.toBeVisible();
  await previewSummary.click();
  await expect(page.locator('[data-testid="recognized-text-preview"] pre').first()).toBeVisible();
  await expect(page.locator('[data-testid="recognized-text-preview"] pre').first()).toContainText(
    rawFirstLine,
  );
  await page.getByRole("button", { name: "确认使用识别结果" }).click();
  const adopted = page.locator("#notice-text");
  await expect(adopted).toBeVisible();
  await expect(adopted).toBeFocused();
  expect(await adopted.inputValue()).toContain(rawFirstLine);

  // 不保存刷新：识别结果未被自动采纳，也没有污染要求
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("requirement-basis-empty").first()).toBeVisible();
  await expect(page.locator("#notice-text")).toHaveCount(0);
  expect(await visibleHasText(page, rawFirstLine)).toBe(false);

  // “手动填写”入口：聚焦输入并提交短文要求（不按字数拒绝）
  await page.getByRole("button", { name: "手动填写" }).first().click();
  const manual = page.locator("#notice-text");
  await expect(manual).toBeVisible();
  await expect(manual).toBeFocused();
  await manual.fill("要求蓝色封面");
  const patchResponse = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/tasks/${task.id}`) && response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "保存修改" }).click();
  expect((await patchResponse).status()).toBe(200);
  await expect(page.getByText("1 份可用审查依据 · 1 份材料")).toBeVisible();

  // 刷新后手工要求保留为新版本且 parseStatus=text_extracted
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("summary", { hasText: "修改要求" }).click();
  await expect(page.locator("#notice-text")).toHaveValue("要求蓝色封面");
  const afterManual = await (await page.request.get(`/api/tasks/${task.id}`)).json();
  expect(afterManual.task.noticeSource.version).toBe(2);
  expect(afterManual.task.noticeSource.parseStatus).toBe("text_extracted");
  const manualSegments = afterManual.task.noticeSource.segments as Array<{ location?: string }>;
  expect(manualSegments.some((segment) => segment.location === "手动填写")).toBe(true);

  // 规则整理 + 人工规则都以手填要求为唯一依据，不含材料文字 ZZ
  await page.getByRole("button", { name: "查看 / 调整审查要求" }).first().click();
  await page.getByRole("button", { name: "整理审查要求" }).click();
  await expect(page.getByRole("button", { name: "新增人工规则" })).toBeVisible();
  await page.getByRole("button", { name: "新增人工规则" }).click();
  await page.locator('form textarea[name="description"]').fill("封面必须为蓝色");
  await page.locator('form input[name="target"]').fill("封面");
  await page.locator('form select[name="strength"]').selectOption("required");
  await page.locator('form select[name="checkability"]').selectOption("deterministic");
  await page.locator('form textarea[name="quotedText"]').fill("要求蓝色封面");
  const rulePatch = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/tasks/${task.id}/rules`) &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "保存为新规则版本" }).click();
  expect((await rulePatch).status()).toBe(201);
  await expect(page.getByText("封面必须为蓝色").first()).toBeVisible();

  const rules = await (await page.request.get(`/api/tasks/${task.id}/rules`)).json();
  const latest = rules.ruleSets[0];
  expect(latest.rules.length).toBe(1);
  expect(latest.rules[0].generationMethod).toBe("manual");
  expect(latest.rules[0].source.quotedText).toBe("要求蓝色封面");
  expect(latest.rules[0].source.sourceId).toBe(afterManual.task.noticeSource.id);
  expect(JSON.stringify(rules)).not.toContain("ZZ");
  expect(JSON.stringify(latest.sourceVersions)).not.toContain("橙色封面");

  // 换源：旧规则集失效，执行检查被服务端 409 拦下，不自动套用旧结论
  const patchV3 = await page.request.patch(`/api/tasks/${task.id}`, {
    data: {
      name: afterManual.task.name,
      description: afterManual.task.description,
      background: afterManual.task.background,
      noticeText: "必须使用绿色封面",
      noticeManualConfirmed: true,
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(patchV3.status(), await patchV3.text()).toBe(200);
  expect((await patchV3.json()).task.noticeSource.version).toBe(3);
  const staleCheck = await page.request.post(`/api/tasks/${task.id}/checks?mode=mock`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(staleCheck.status()).toBe(409);
  expect((await staleCheck.json()).error).toContain("来源已变化");
  // 旧规则集仍保留在历史中（不删除历史）
  const historyRules = await (await page.request.get(`/api/tasks/${task.id}/rules`)).json();
  expect(historyRules.ruleSets.length).toBeGreaterThanOrEqual(2);
  // 失败可重试：重新整理后得到当前来源的新规则
  const regenerated = await page.request.post(`/api/tasks/${task.id}/rules?mode=mock`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(regenerated.status(), await regenerated.text()).toBe(201);
  const fresh = (await regenerated.json()).ruleSet;
  expect(fresh.sourceVersion).toBe(3);
  expect(fresh.rules.some((rule: { description: string }) => rule.description.includes("绿色封面"))).toBe(
    true,
  );
  expect(JSON.stringify(fresh)).not.toContain("ZZ");

  // 克隆：部分解析的来源不把识别残片带入副本，也不把残片当成可用依据
  const cloneResponse = await page.request.post(`/api/tasks/${task.id}/clone`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  // 当前任务已手填为可用要求，副本保留已确认的要求文本
  expect(cloneResponse.status()).toBe(201);
  const usableClone = (await cloneResponse.json()).task;
  expect(usableClone.noticeSource.originalText).toBe("必须使用绿色封面");
  expect(usableClone.noticeSource.parseStatus).toBe("text_extracted");

  const partialTask = await createPartialTask(page.request, `clone-${Date.now().toString(36)}`);
  const partialCloneResponse = await page.request.post(`/api/tasks/${partialTask.id}/clone`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(partialCloneResponse.status()).toBe(201);
  const partialClone = (await partialCloneResponse.json()).task;
  expect(partialClone.noticeSource.parseStatus).toBe("failed");
  expect(partialClone.noticeSource.originalText).toBe("");
  const cloneRules = await page.request.post(`/api/tasks/${partialClone.id}/rules?mode=mock`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(cloneRules.status()).toBe(422);
  await page.goto(`/tasks/${partialClone.id}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("requirement-basis-empty").first()).toBeVisible();
  await expect(page.locator("#notice-text")).toHaveCount(0);
  expect(await visibleHasText(page, rawFirstLine)).toBe(false);

  // “补充通知”入口：打开补充来源折叠区；补入有效补充来源后可提取规则
  await page.goto(`/tasks/${partialTask.id}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "补充通知" }).first().click();
  await expect(page.locator("#supplement-sources")).toHaveAttribute("open", "");
  const supplement = await page.request.post(`/api/tasks/${partialTask.id}/sources`, {
    multipart: {
      sourceFile: {
        name: "补充通知.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("补充通知：封面必须为蓝色，且必须提交说明书。", "utf-8"),
      },
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(supplement.status(), await supplement.text()).toBe(201);
  const supplementId = (await supplement.json()).source.id as string;
  // 同样的残片文件作为补充来源（partial）不会被当作依据
  const partialPdf = createReviewPdf(["scan", "blank"]);
  const partialSupplement = await page.request.post(`/api/tasks/${partialTask.id}/sources`, {
    multipart: {
      sourceFile: { name: "补充扫描件.pdf", mimeType: "application/pdf", buffer: partialPdf },
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(partialSupplement.status(), await partialSupplement.text()).toBe(201);
  expect((await partialSupplement.json()).source.parseStatus).toBe("partial");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("1 份可用审查依据 · 0 份材料")).toBeVisible();
  await page.getByRole("button", { name: "查看 / 调整审查要求" }).first().click();
  await page.getByRole("button", { name: "整理审查要求" }).click();
  const fromSupplement = await (await page.request.get(`/api/tasks/${partialTask.id}/rules`)).json();
  const supplementRuleSet = fromSupplement.ruleSets[0];
  expect(supplementRuleSet.rules.length).toBeGreaterThan(0);
  expect(
    supplementRuleSet.rules.every(
      (rule: { source: { sourceId: string } }) => rule.source.sourceId === supplementId,
    ),
  ).toBe(true);
  expect(JSON.stringify(supplementRuleSet)).not.toContain(rawFirstLine);
  expect(JSON.stringify(supplementRuleSet)).not.toContain("ZZ");

  // 多账号隔离：另一个账号无法读取、修改或提取该任务
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await registerAndLogin(otherPage, "A11B");
  const otherList = await (await otherPage.request.get("/api/tasks")).json();
  expect(otherList.tasks.some((item: { id: string }) => item.id === task.id)).toBe(false);
  const otherGet = await otherPage.request.get(`/api/tasks/${task.id}`);
  expect([403, 404]).toContain(otherGet.status());
  const otherPatch = await otherPage.request.patch(`/api/tasks/${task.id}`, {
    data: {
      name: "越权修改",
      description: "",
      background: { projectType: "", projectStage: "", collaborationScope: "unknown" },
      noticeText: "越权修改要求",
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect([403, 404]).toContain(otherPatch.status());
  const otherRules = await otherPage.request.post(`/api/tasks/${task.id}/rules?mode=mock`, {
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect([403, 404]).toContain(otherRules.status());
  await otherContext.close();
});
