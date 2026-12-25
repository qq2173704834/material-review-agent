import { expect, test } from "@playwright/test";

test("学校搜索合并筛选与选择，并显示目录档案而不展示通知免责声明", async ({ page }) => {
  const username = `CampusPicker${Date.now()}`;
  const password = "Campus-Picker-2026!";
  expect(
    (await page.request.post("/api/auth/register", { data: { username, password } })).status(),
  ).toBe(201);
  expect(
    (await page.request.post("/api/auth/login", { data: { username, password } })).ok(),
  ).toBeTruthy();
  await page.goto("/campus");

  const picker = page.getByRole("combobox", { name: "搜索或选择学校" });
  await picker.fill("北");
  const options = page.getByRole("listbox", { name: "匹配的学校" });
  await expect(options.getByRole("option", { name: /北京大学/u })).toBeVisible();
  await expect(options.getByRole("option", { name: /北华大学/u })).toBeVisible();
  await options
    .getByRole("option", { name: "北京第二外国语学院 · 北京市 · 本科", exact: true })
    .click();
  await expect(picker).toHaveValue("北京第二外国语学院");
  await page.getByRole("button", { name: "保存学校" }).click();

  const profile = page.getByRole("region", { name: "学校信息与通知入口" });
  await expect(profile).toContainText("教育部学校代码 4111010031");
  await expect(profile.getByRole("link", { name: "教育部学校名录" })).toBeVisible();
  await expect(profile.getByText(/当前目录已收录|学校已收录，暂未收录/u)).toHaveCount(0);
});
