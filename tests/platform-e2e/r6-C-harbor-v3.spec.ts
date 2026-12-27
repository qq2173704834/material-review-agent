import { expect, test, type Page } from "@playwright/test";
import {
  HARBOR_EXPECTED_ANCHORS,
  HARBOR_MOTION,
  type HarborTarget,
} from "../../src/components/partner-harbor/harbor-targets";

// R6-C third-revision browser regression. Mounts the standalone PartnerHarbor
// component through the isolated preview harness:
//   PARTNER_HARBOR_PREVIEW_URL=http://127.0.0.1:3293/
//   PARTNER_HARBOR_CHROMIUM=<path to chrome-headless-shell>
const PREVIEW_URL = process.env.PARTNER_HARBOR_PREVIEW_URL ?? "http://127.0.0.1:3293/";
const CHROMIUM_EXECUTABLE = process.env.PARTNER_HARBOR_CHROMIUM;
test.use(CHROMIUM_EXECUTABLE ? { launchOptions: { executablePath: CHROMIUM_EXECUTABLE } } : {});

const logText = (page: Page): Promise<string> => page.getByTestId("preview-log").innerText();
const hostData = (page: Page): Promise<{ [name: string]: string | undefined } | null> =>
  page.evaluate(() => {
    const host = document.querySelector('[data-testid="harbor-canvas"]') as HTMLElement | null;
    return host ? { ...host.dataset } : null;
  });

async function openHarbor(page: Page, query = ""): Promise<void> {
  await page.goto(PREVIEW_URL + query, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("partner-harbor")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("partner-harbor")).not.toHaveAttribute(
    "data-scene-state",
    "loading",
    { timeout: 30_000 },
  );
}

async function clickAnchor(page: Page, target: HarborTarget): Promise<void> {
  const sea = await page.getByTestId("harbor-sea").boundingBox();
  expect(sea).not.toBeNull();
  const anchor = HARBOR_EXPECTED_ANCHORS[target];
  const before = await logText(page);
  await page.mouse.click(sea!.x + anchor.x * sea!.width, sea!.y + anchor.y * sea!.height);
  await expect(page.getByTestId("preview-log")).not.toHaveText(before, { timeout: 5_000 });
  await expect(page.locator(`[data-harbor-control="${target}"]`)).toBeFocused();
}

test("r6-C v3 sea ratio, action bar and three projected callbacks", async ({ page }) => {
  await openHarbor(page);
  const sea = await page.getByTestId("harbor-sea").boundingBox();
  expect(sea!.width / sea!.height).toBeCloseTo(718 / 419, 2);
  const barH = await page
    .locator('[data-testid="partner-harbor"] [role="group"]')
    .evaluate((el) => el.getBoundingClientRect().height);
  expect(barH).toBe(64);
  const labels = await page.locator("[data-harbor-control]").allTextContents();
  expect(labels.map((text) => text.trim())).toEqual(["聊一聊", "记忆瓶", "小屋设置"]);

  for (const target of ["talk", "memory", "settings"] as const) {
    await clickAnchor(page, target);
  }
  const log = await logText(page);
  expect(log).toContain("talk");
  expect(log).toContain("memory");
  expect(log).toContain("settings");

  // Empty water and drags must never open a dialog.
  const before = await logText(page);
  await page.mouse.click(sea!.x + sea!.width * 0.52, sea!.y + sea!.height * 0.93);
  await page.mouse.move(
    sea!.x + anchorPx(sea!.width, "talk").x,
    sea!.y + anchorPx(sea!.height, "talk").y,
  );
  await page.mouse.down();
  await page.mouse.move(sea!.x + 40, sea!.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("preview-log")).toHaveText(before);
});

function anchorPx(size: number, target: HarborTarget): { x: number; y: number } {
  const a = HARBOR_EXPECTED_ANCHORS[target];
  return { x: a.x * size, y: a.y * size };
}

test("r6-C keyboard order, focus ring and exclusive gesture actions", async ({ page }) => {
  await openHarbor(page);
  const order: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Tab");
    order.push(
      await page.evaluate(() =>
        document.activeElement instanceof HTMLButtonElement
          ? (document.activeElement.dataset.harborControl ?? "")
          : "",
      ),
    );
  }
  expect(order).toEqual(["talk", "memory", "settings"]);
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outline);
  expect(outline).toContain("3px solid");

  await page.locator('[data-harbor-control="talk"]').click();
  expect((await hostData(page))?.harborAction).toBe("nod");
  await page.waitForTimeout(700);
  expect((await hostData(page))?.harborAction).toBe("idle");
  await page.locator('[data-harbor-control="memory"]').dispatchEvent("click");
  await page.waitForTimeout(160);
  expect((await hostData(page))?.harborBubbles).toBe("3");
  expect(HARBOR_MOTION.nodMs).toBe(560);
});

test("r6-C reduced motion keeps the WebGL frame static", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await openHarbor(page);
  const first = await page.evaluate(() =>
    (document.querySelector("canvas[data-harbor-canvas]") as HTMLCanvasElement | null)?.toDataURL(),
  );
  await page.waitForTimeout(400);
  const second = await page.evaluate(() =>
    (document.querySelector("canvas[data-harbor-canvas]") as HTMLCanvasElement | null)?.toDataURL(),
  );
  expect(first).toBe(second);
  expect((await hostData(page))?.animationState).toBe("static");
  await context.close();
});

test("r6-C mobile touch, 52px bar and no horizontal overflow", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await openHarbor(page);
  const barH = await page
    .locator('[data-testid="partner-harbor"] [role="group"]')
    .evaluate((el) => el.getBoundingClientRect().height);
  expect(barH).toBe(52);
  const sea = await page.getByTestId("harbor-sea").boundingBox();
  for (const target of ["talk", "memory", "settings"] as const) {
    const before = await logText(page);
    const a = HARBOR_EXPECTED_ANCHORS[target];
    await page.touchscreen.tap(sea!.x + a.x * sea!.width, sea!.y + a.y * sea!.height);
    await expect(page.getByTestId("preview-log")).not.toHaveText(before);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
  await context.close();
});

test("r6-C fallback without WebGL keeps all three hotspots and callbacks", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (args[0] === "webgl" || args[0] === "webgl2" || args[0] === "experimental-webgl") {
        return null;
      }
      return original.apply(this, args);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  const page = await context.newPage();
  await openHarbor(page);
  await expect(page.getByTestId("partner-harbor")).toHaveAttribute("data-scene-state", "fallback");
  await expect(page.getByTestId("harbor-fallback")).toBeVisible();
  const hotspots = await page.locator("[data-harbor-hotspot]").count();
  expect(hotspots).toBe(3);
  for (const target of ["talk", "memory", "settings"] as const) {
    await page.locator(`[data-harbor-hotspot="${target}"]`).click();
    await expect(page.getByTestId("preview-log")).toContainText(target);
  }
  await context.close();
});
