import { expect, test } from "@playwright/test";

for (const capability of ["unsupported", "success", "failure"] as const) {
  test("语音输入 " + capability, async ({ page }) => {
    await page.addInitScript((mode) => {
      Reflect.deleteProperty(window, "webkitSpeechRecognition");
      Reflect.deleteProperty(window, "SpeechRecognition");
      if (mode === "unsupported") return;
      class TestRecognition {
        onerror?: () => void;
        onend?: () => void;
        onresult?: (event: unknown) => void;
        start(): void {
          queueMicrotask(() => {
            if (mode === "success")
              this.onresult?.({ results: [[{ transcript: "六级听力怎么练" }]] });
            else this.onerror?.();
            this.onend?.();
          });
        }
        abort(): void {}
      }
      Object.defineProperty(window, "SpeechRecognition", { value: TestRecognition });
    }, capability);
    await page.request.post("/api/auth/sample");
    await page.goto("/");
    await page.getByRole("button", { name: "问备考助手" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("拍题或语音输入", { exact: true }).click();
    const button = dialog.getByRole("button", { name: "语音转文字" });
    if (capability === "unsupported") {
      await expect(button).toHaveCount(0);
      await expect(dialog.getByText("当前浏览器可使用文字或图片提问。")).toBeVisible();
      return;
    }
    await button.click();
    if (capability === "success")
      await expect(dialog.locator("textarea")).toHaveValue("六级听力怎么练");
    else await expect(dialog.getByText(/未能识别声音/)).toBeVisible();
  });
}
