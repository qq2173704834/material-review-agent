import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("两个领域的演示独立创建、载入修订和重新开始 ENG-010", async ({ request, page }) => {
  const username = `demo_e2e_${randomUUID().slice(0, 8)}`;
  const password = "Demo-e2e-2026!";
  const registration = await request.post("/api/auth/register", {
    data: { username, password, nickname: "演示流程测试" },
  });
  expect(registration.status()).toBe(201);
  const login = await request.post("/api/auth/login", { data: { username, password } });
  expect(login.ok()).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);

  const created: string[] = [];
  for (const domain of ["competition", "grant"]) {
    const response = await request.post("/api/demos", { data: { domain } });
    expect(response.status()).toBe(201);
    const { taskId } = await response.json();
    created.push(taskId);
    const initial = (await (await request.get(`/api/tasks/${taskId}`)).json()).task;
    expect(initial.materials).toHaveLength(2);
    await page.goto(`/tasks/${taskId}?verdict=all`);
    await page.getByText("补充要求 / 来源附件").click();
    await page.getByRole("button", { name: "载入演示修订材料" }).click();
    await expect(
      page.getByRole("region", { name: "合成案例演示" }).getByRole("status"),
    ).toContainText("修订材料已载入");
    const revised = (await (await request.get(`/api/tasks/${taskId}`)).json()).task;
    expect(revised.materials).toHaveLength(3);
    expect(
      revised.materials.filter((item: { version: number }) => item.version === 2),
    ).toHaveLength(2);
    await expect(
      page.getByText(domain === "competition" ? "授权证明.txt" : "预算说明.txt", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "重新创建初始案例" }).click();
    await expect(page).not.toHaveURL(new RegExp(`/tasks/${taskId}(?:[?]|$)`));
    const resetId = new URL(page.url()).pathname.split("/").pop()!;
    created.push(resetId);
    expect((await (await request.get(`/api/tasks/${resetId}`)).json()).task.materials).toHaveLength(
      2,
    );
    expect((await (await request.get(`/api/tasks/${taskId}`)).json()).task.materials).toHaveLength(
      3,
    );
  }
  for (const id of created) await request.delete(`/api/tasks/${id}`);
});
