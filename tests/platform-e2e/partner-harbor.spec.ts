import { test, expect, type Page } from "@playwright/test";
import {
  HARBOR_EXPECTED_ANCHORS,
  HARBOR_MOTION,
  HARBOR_TARGETS,
  type HarborTarget,
} from "../../src/components/partner-harbor/harbor-targets";

// PartnerHarbor is delivered as a standalone client component with no route of
// its own, so this spec drives the isolated preview harness that mounts it with
// three recording callbacks. Start it (or point at an equivalent harness):
//   PARTNER_HARBOR_PREVIEW_URL=http://127.0.0.1:3276/
// The harness exposes data-testid="partner-harbor" (the component root),
// data-testid="harbor-canvas" (the stage host) and data-testid="preview-log"
// (comma-separated callback log), plus "preview-toggle" / "preview-unmount".
//
// The repository toolchain pins a Chromium build that may be absent on this
// machine; set PARTNER_HARBOR_CHROMIUM to an installed chrome-headless-shell
// executable to launch it explicitly.
const PREVIEW_URL = process.env.PARTNER_HARBOR_PREVIEW_URL ?? "http://127.0.0.1:3276/";
const CHROMIUM_EXECUTABLE = process.env.PARTNER_HARBOR_CHROMIUM;

test.use(CHROMIUM_EXECUTABLE ? { launchOptions: { executablePath: CHROMIUM_EXECUTABLE } } : {});

const FLOAT_HEIGHT_RATIO_LIMIT = 2;

interface SceneGeometry {
  frame: { x: number; y: number; width: number; height: number };
  norm: Record<HarborTarget, { x: number; y: number }>;
  px: Record<HarborTarget, { x: number; y: number }>;
}

async function openHarbor(page: Page, query = ""): Promise<void> {
  await page.goto(PREVIEW_URL + query, { waitUntil: "domcontentloaded" });
  const root = page.getByTestId("partner-harbor");
  await expect(root).toBeVisible({ timeout: 30_000 });
  await expect(root).not.toHaveAttribute("data-scene-state", "loading", { timeout: 30_000 });
}

async function openReady(page: Page, query = ""): Promise<void> {
  await openHarbor(page, query);
  await expect(page.getByTestId("partner-harbor")).toHaveAttribute("data-scene-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("harbor-canvas")).toHaveAttribute("data-rendered", "true");
  // Let the first two animation frames settle so anchors reflect the final layout.
  await page.waitForTimeout(120);
}

/** Projects the live anchors published by the stage (`data-harbor-anchor-*`). */
async function readScene(page: Page): Promise<SceneGeometry> {
  const raw = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="partner-harbor"]');
    const host = document.querySelector<HTMLElement>('[data-testid="harbor-canvas"]');
    if (!root || !host) throw new Error("harbour is not mounted");
    const rect = root.getBoundingClientRect();
    const parse = (value: string | undefined): { x: number; y: number } => {
      const parts = (value ?? "").split(",");
      return { x: Number(parts[0] ?? Number.NaN), y: Number(parts[1] ?? Number.NaN) };
    };
    return {
      frame: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      talk: parse(host.dataset.harborAnchorTalk),
      settings: parse(host.dataset.harborAnchorSettings),
      memory: parse(host.dataset.harborAnchorMemory),
    };
  });
  const norm: Record<HarborTarget, { x: number; y: number }> = {
    talk: raw.talk,
    settings: raw.settings,
    memory: raw.memory,
  };
  const px: Record<HarborTarget, { x: number; y: number }> = {
    talk: {
      x: raw.frame.x + raw.talk.x * raw.frame.width,
      y: raw.frame.y + raw.talk.y * raw.frame.height,
    },
    settings: {
      x: raw.frame.x + raw.settings.x * raw.frame.width,
      y: raw.frame.y + raw.settings.y * raw.frame.height,
    },
    memory: {
      x: raw.frame.x + raw.memory.x * raw.frame.width,
      y: raw.frame.y + raw.memory.y * raw.frame.height,
    },
  };
  return { frame: raw.frame, norm, px };
}

async function feedbackSnapshot(page: Page): Promise<Record<HarborTarget, string | undefined>> {
  return page.evaluate(() => {
    const read = (id: string): string | undefined =>
      document.querySelector<HTMLElement>(`[data-harbor-control="${id}"]`)?.dataset.feedback;
    return { talk: read("talk"), settings: read("settings"), memory: read("memory") };
  });
}

async function logText(page: Page): Promise<string> {
  return (await page.getByTestId("preview-log").innerText()).trim();
}

async function controlLog(page: Page): Promise<string[]> {
  const text = await logText(page);
  return text ? text.split(",") : [];
}

function expectChrome(control: {
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  radius: string;
}): void {
  expect(control.height).toBeGreaterThanOrEqual(44);
  expect(control.width).toBeGreaterThanOrEqual(44);
  expect(control.radius).toBe("12px");
  expect(control.fontSize).toBeGreaterThanOrEqual(12);
  expect(control.lineHeight).toBeGreaterThanOrEqual(16);
}

test.describe("partner harbour · 桌面三维", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("真实渲染三维港湾：5:3 构图、运动参数、投影锚点和三个回调一一对应", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openReady(page);

    const root = page.getByTestId("partner-harbor");
    const host = page.getByTestId("harbor-canvas");
    const canvas = host.locator("canvas[data-harbor-canvas]");

    // The scene is WebGL, never an iframe, bitmap screenshot or the SVG fallback.
    await expect(root.locator("iframe")).toHaveCount(0);
    await expect(root.locator("img")).toHaveCount(0);
    await expect(page.getByTestId("harbor-fallback")).toHaveCount(0);
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((node) => (node as HTMLCanvasElement).width)).toBeGreaterThan(600);
    expect(await canvas.evaluate((node) => (node as HTMLCanvasElement).height)).toBeGreaterThan(
      360,
    );

    // Desktop postcard is 5:3 and the stage is capped to a modest pixel ratio.
    const box = await root.boundingBox();
    expect(box).not.toBeNull();
    const ratio = box!.width / box!.height;
    expect(Math.abs(ratio - 5 / 3)).toBeLessThan(0.02);
    const pixelRatio = Number(await host.getAttribute("data-harbor-pixel-ratio"));
    expect(pixelRatio).toBeGreaterThan(0);
    expect(pixelRatio).toBeLessThanOrEqual(1.5);

    // One calm rhythm: whale 4 s, bottle 6 s, tap pulse 180 ms; float stays under 2% of the frame.
    await expect(host).toHaveAttribute(
      "data-harbor-motion",
      `whale:${HARBOR_MOTION.whaleFloatPeriodMs}ms:0.89%;bottle:${HARBOR_MOTION.bottlePeriodMs}ms:0.68%;pulse:${HARBOR_MOTION.pulseMs}ms`,
    );
    const motion = (await host.getAttribute("data-harbor-motion")) ?? "";
    for (const [, value] of motion.matchAll(/:(\d+\.\d+)%/gu)) {
      expect(Number(value)).toBeLessThanOrEqual(FLOAT_HEIGHT_RATIO_LIMIT);
    }
    await expect(host).toHaveAttribute("data-animation-state", "running");

    // A small draw-call budget keeps software and low-end GPUs viable.
    const calls = Number(await host.getAttribute("data-harbor-calls"));
    expect(calls).toBeGreaterThan(8);
    expect(calls).toBeLessThanOrEqual(32);
    expect(Number(await host.getAttribute("data-harbor-triangles"))).toBeLessThan(120_000);

    // Live projection matches the documented anchors, so pointer coordinates are honest.
    const scene = await readScene(page);
    for (const target of HARBOR_TARGETS) {
      expect(Math.abs(scene.norm[target].x - HARBOR_EXPECTED_ANCHORS[target].x)).toBeLessThan(0.02);
      expect(Math.abs(scene.norm[target].y - HARBOR_EXPECTED_ANCHORS[target].y)).toBeLessThan(0.02);
    }

    // Clicking the whale, the book house and the bottle fires exactly its own callback.
    const log = page.getByTestId("preview-log");
    for (const target of ["talk", "settings", "memory"] as const) {
      const point = scene.px[target];
      await page.mouse.click(point.x, point.y);
      const immediate = await feedbackSnapshot(page);
      expect(immediate[target]).toBe("true");
      for (const other of HARBOR_TARGETS.filter((item) => item !== target)) {
        expect(immediate[other]).toBe("false");
      }
      const control = page.locator(`[data-harbor-control="${target}"]`);
      await expect(control).toBeFocused();
      const list = await controlLog(page);
      expect(list.at(-1)).toBe(target);
      expect(list.filter((item) => item === target)).toHaveLength(1);
      await expect
        .poll(async () => {
          const snapshot = await feedbackSnapshot(page);
          return snapshot[target];
        })
        .toBe("false");
      await expect(log).toContainText(target);
    }
    expect(await controlLog(page)).toEqual(["talk", "settings", "memory"]);
    const feedbackAnim = await page.evaluate(() => {
      const control = document.querySelector<HTMLElement>('[data-harbor-control="settings"]');
      return control ? getComputedStyle(control).transitionDuration : "";
    });
    expect(feedbackAnim).toContain("0.16s");

    // Taps on sky and open water fire nothing.
    const before = await logText(page);
    await page.mouse.click(
      scene.frame.x + scene.frame.width * 0.52,
      scene.frame.y + scene.frame.height * 0.9,
    );
    await page.mouse.click(
      scene.frame.x + scene.frame.width * 0.46,
      scene.frame.y + scene.frame.height * 0.1,
    );
    await page.mouse.click(
      scene.frame.x + scene.frame.width * 0.06,
      scene.frame.y + scene.frame.height * 0.78,
    );
    await page.waitForTimeout(120);
    expect(await logText(page)).toBe(before);

    // A drag that starts on the whale but travels more than the slop is not a tap.
    await page.mouse.move(scene.px.talk.x, scene.px.talk.y);
    await page.mouse.down();
    await page.mouse.move(scene.px.talk.x + 44, scene.px.talk.y - 12, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    expect(await logText(page)).toBe(before);

    // Hovering an object links the matching button in both directions.
    await page.mouse.move(scene.px.memory.x, scene.px.memory.y);
    await expect(page.locator('[data-harbor-control="memory"]')).toHaveAttribute(
      "data-linked",
      "true",
    );
    await expect(page.locator('[data-harbor-control="talk"]')).toHaveAttribute(
      "data-linked",
      "false",
    );
    await page.mouse.move(
      scene.frame.x + scene.frame.width * 0.52,
      scene.frame.y + scene.frame.height * 0.9,
    );
    await expect(page.locator('[data-harbor-control="memory"]')).toHaveAttribute(
      "data-linked",
      "false",
    );

    // Controls follow the brand tokens: 12px radius, 44px target, ink text, 18px Lucide icons.
    const chrome = await page.evaluate(
      (ids) => {
        const frame = document.querySelector<HTMLElement>('[data-testid="partner-harbor"]');
        const rect = frame?.getBoundingClientRect();
        return ids.map((id) => {
          const control = document.querySelector<HTMLElement>(`[data-harbor-control="${id}"]`);
          if (!control || !rect) throw new Error(`missing control ${id}`);
          const style = getComputedStyle(control);
          const box = control.getBoundingClientRect();
          const icon = control.querySelector("svg");
          const iconBox = icon?.getBoundingClientRect();
          return {
            id,
            width: box.width,
            height: box.height,
            radius: style.borderRadius,
            fontSize: parseFloat(style.fontSize),
            lineHeight: parseFloat(style.lineHeight),
            color: style.color,
            left: box.left - rect.left,
            top: box.top - rect.top,
            right: rect.right - box.right,
            bottom: rect.bottom - box.bottom,
            iconWidth: iconBox?.width ?? 0,
            iconHeight: iconBox?.height ?? 0,
            text: control.textContent?.trim() ?? "",
          };
        });
      },
      HARBOR_TARGETS.map((target) => target as string),
    );
    expect(chrome.map((item) => item.id)).toEqual([...HARBOR_TARGETS]);
    for (const control of chrome) {
      expectChrome(control);
      expect(control.color).toBe("rgb(31, 27, 58)");
      expect(control.iconWidth).toBeGreaterThanOrEqual(18);
      expect(control.iconWidth).toBeLessThanOrEqual(20);
      expect(control.iconHeight).toBeGreaterThanOrEqual(18);
      expect(control.iconHeight).toBeLessThanOrEqual(20);
      expect(control.left).toBeGreaterThanOrEqual(10);
      expect(control.top).toBeGreaterThanOrEqual(10);
      expect(control.right).toBeGreaterThanOrEqual(10);
      expect(control.bottom).toBeGreaterThanOrEqual(10);
    }
    const [settings, talk, memory] = chrome;
    expect(talk!.text).toContain("和阿屿聊聊");
    expect(settings!.text).toContain("学习小屋");
    expect(memory!.text).toContain("记忆瓶");
    // Top-right settings pill and the bottom-left talk pill never collide with the bottle.
    expect(talk!.left + talk!.width).toBeLessThan(memory!.left);
    expect(settings!.top + settings!.height).toBeLessThan(talk!.top);
    // Brand plaque keeps the same 12px control radius and 13px label.
    const brand = await page
      .locator('[data-testid="partner-harbor"] > p')
      .first()
      .evaluate((node) => {
        const style = getComputedStyle(node);
        return { radius: style.borderRadius, text: node.textContent ?? "" };
      });
    expect(brand.text).toContain("我们的学习港湾");
    expect(brand.radius).toBe("12px");
    expect(errors).toEqual([]);
  });

  test("键盘按顺序操作三个入口，焦点回归对应按钮并保留可见焦点环", async ({ page }) => {
    await openReady(page);
    const scene = await readScene(page);
    const log = page.getByTestId("preview-log");

    // Tab visits the three controls in reading order.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
    });
    const order: string[] = [];
    for (let index = 0; index < 3; index++) {
      await page.keyboard.press("Tab");
      order.push(
        (await page.evaluate(
          () => (document.activeElement as HTMLElement | null)?.dataset.harborControl ?? "",
        )) || (await page.evaluate(() => document.activeElement?.tagName ?? "")),
      );
    }
    expect(order).toEqual(["settings", "talk", "memory"]);

    // Enter and Space both activate, and the focused pill keeps its purple ring and 12px radius.
    await page.locator('[data-harbor-control="talk"]').focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => controlLog(page)).toEqual(["talk"]);
    const focusRing = await page.evaluate(() => {
      const control = document.activeElement as HTMLElement;
      const style = getComputedStyle(control);
      return {
        outlineColor: style.outlineColor,
        outlineWidth: style.outlineWidth,
        outlineStyle: style.outlineStyle,
        offset: style.outlineOffset,
        radius: style.borderRadius,
        linked: control.dataset.linked,
      };
    });
    expect(focusRing.outlineColor).toBe("rgb(109, 79, 216)");
    expect(focusRing.outlineWidth).toBe("3px");
    expect(focusRing.outlineStyle).toBe("solid");
    expect(focusRing.radius).toBe("12px");
    expect(focusRing.linked).toBe("true");

    await page.keyboard.press("Tab");
    await expect(page.locator('[data-harbor-control="memory"]')).toBeFocused();
    await page.keyboard.press("Space");
    await expect.poll(() => controlLog(page)).toEqual(["talk", "memory"]);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator('[data-harbor-control="settings"]')).toBeFocused();
    await page.keyboard.press("Space");
    await expect.poll(() => controlLog(page)).toEqual(["talk", "memory", "settings"]);

    // A pointer tap on the canvas leaves focus on the matching button, so a dialog that
    // restores focus on close returns it to the right corner of the harbour.
    for (const target of HARBOR_TARGETS) {
      const point = scene.px[target];
      await page.mouse.click(point.x, point.y);
      await expect(page.locator(`[data-harbor-control="${target}"]`)).toBeFocused();
    }
    expect((await controlLog(page)).slice(-3)).toEqual(["settings", "talk", "memory"]);
    await expect(log).toContainText("memory");
  });

  test("低帧设备先降画布像素比，持续过低再回退手绘港湾且回调保持可用", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
      window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
        window.setTimeout(() => callback(performance.now()), 55);
      window.cancelAnimationFrame = (frame: number): void => window.clearTimeout(frame);
    });
    await openHarbor(page);
    const root = page.getByTestId("partner-harbor");
    await expect(root).toHaveAttribute("data-scene-state", "ready");
    const host = page.getByTestId("harbor-canvas");
    // Even on a 2x screen the harbour caps its backing store at 1.5x.
    await expect(host).toHaveAttribute("data-harbor-pixel-ratio", "1.5");
    await expect(host).toHaveAttribute("data-harbor-quality", "reduced", { timeout: 12_000 });
    const backing = await host.locator("canvas[data-harbor-canvas]").evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      return { width: canvas.width, css: canvas.clientWidth };
    });
    expect(backing.width).toBe(backing.css);
    await expect(host).toHaveAttribute("data-harbor-pixel-ratio", "1");

    // Still under 24 fps for another three seconds: fall over to the hand-drawn harbour.
    await expect(root).toHaveAttribute("data-scene-state", "fallback", { timeout: 12_000 });
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.getByTestId("harbor-fallback")).toBeVisible();
    await expect(root.locator('[role="status"]')).toContainText("设备性能有限");
    await page.locator('[data-harbor-control="talk"]').click();
    await expect.poll(() => controlLog(page)).toEqual(["talk"]);
  });

  test("偏好减少动态时画面完全静止，点击仍触发回调", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openReady(page);
    const host = page.getByTestId("harbor-canvas");
    const canvas = host.locator("canvas[data-harbor-canvas]");
    await expect(host).toHaveAttribute("data-animation-state", "static");
    await expect(host).toHaveAttribute("data-harbor-reduced-motion", "true");
    const first = await canvas.screenshot();
    await page.waitForTimeout(520);
    const second = await canvas.screenshot();
    expect(second.equals(first)).toBe(true);

    const scene = await readScene(page);
    const pressed: HarborTarget[] = [];
    for (const target of HARBOR_TARGETS) {
      await page.mouse.click(scene.px[target].x, scene.px[target].y);
      const immediate = await feedbackSnapshot(page);
      expect(immediate[target]).toBe("true");
      for (const other of HARBOR_TARGETS.filter((item) => item !== target)) {
        expect(immediate[other]).toBe("false");
      }
      await expect(page.locator(`[data-harbor-control="${target}"]`)).toBeFocused();
      pressed.push(target);
      await expect.poll(() => controlLog(page)).toEqual([...pressed]);
    }
    const motion = await page.evaluate(() => ({
      pill: getComputedStyle(document.querySelector<HTMLElement>('[data-harbor-control="talk"]')!)
        .transitionDuration,
      still: getComputedStyle(document.querySelector<HTMLElement>('[data-harbor-control="talk"]')!)
        .animationName,
    }));
    expect(motion.pill).toBe("0s");
    expect(motion.still).toBe("none");
    await expect(host).toHaveAttribute("data-animation-state", "static");
  });

  test("隐藏与离屏暂停循环，卸载释放画布，反复挂载不残留", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openReady(page);
    const root = page.getByTestId("partner-harbor");
    const host = page.getByTestId("harbor-canvas");
    await expect(host).toHaveAttribute("data-animation-state", "running");

    // CSS hidden (e.g. a collapsed tab) pauses the loop and resumes on return.
    await host.evaluate((node) => {
      (node as HTMLElement).style.display = "none";
    });
    await expect(host).toHaveAttribute("data-animation-state", "paused");
    await host.evaluate((node) => {
      (node as HTMLElement).style.display = "";
    });
    await expect(host).toHaveAttribute("data-animation-state", "running");

    // Background tab pauses through the visibility API.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(host).toHaveAttribute("data-animation-state", "paused");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(host).toHaveAttribute("data-animation-state", "running");

    // Scrolling the harbour out of the viewport also parks the loop.
    await page.evaluate(() => {
      const spacer = document.createElement("div");
      spacer.id = "harbor-test-spacer";
      spacer.style.height = "4000px";
      document.body.appendChild(spacer);
      window.scrollTo(0, 3000);
    });
    await expect(host).toHaveAttribute("data-animation-state", "paused");
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.getElementById("harbor-test-spacer")?.remove();
    });
    await expect(host).toHaveAttribute("data-animation-state", "running");

    // Unmount removes the WebGL canvas; repeated mounts never stack canvases or listeners.
    const toggle = page.getByTestId("preview-toggle");
    for (let cycle = 0; cycle < 4; cycle++) {
      await toggle.click();
      await expect(page.getByTestId("preview-unmounted")).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(0);
      await toggle.click();
      await expect(root).toHaveAttribute("data-scene-state", "ready", { timeout: 30_000 });
      await expect(host).toHaveAttribute("data-animation-state", "running");
      await expect(page.locator("canvas")).toHaveCount(1);
      await expect(host.locator("canvas[data-harbor-canvas]")).toHaveCount(1);
    }
    await expect(page.getByTestId("preview-mount-count")).toContainText("9");
    expect(errors).toEqual([]);
  });

  test("长名字截断省略且不溢出，空名字回落到小鲸鱼", async ({ page }) => {
    await openReady(page, "?name=long");
    const long = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="partner-harbor"]')!;
      const control = document.querySelector<HTMLElement>('[data-harbor-control="talk"]')!;
      const label = control.querySelector<HTMLElement>("span")!;
      const rect = root.getBoundingClientRect();
      const box = control.getBoundingClientRect();
      return {
        name: root.dataset.partnerName ?? "",
        regionLabel: root.getAttribute("aria-label") ?? "",
        controlLabel: control.getAttribute("aria-label") ?? "",
        title: control.getAttribute("title") ?? "",
        text: label.textContent ?? "",
        truncated: label.scrollWidth > label.clientWidth,
        overflowsFrame: box.left < rect.left || box.right > rect.right,
        frameOverflow: root.scrollWidth - root.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(long.name).toBe("来自东海每天一起复习听力的纸帽小鲸鱼同学");
    expect(long.regionLabel).toContain(long.name);
    expect(long.controlLabel).toBe(`和${long.name}聊聊`);
    expect(long.title).toBe(`和${long.name}聊聊`);
    expect(long.text).toBe(`和${long.name}聊聊`);
    expect(long.truncated).toBe(true);
    expect(long.overflowsFrame).toBe(false);
    expect(long.frameOverflow).toBeLessThanOrEqual(0);
    expect(long.pageOverflow).toBeLessThanOrEqual(0);

    await openReady(page, "?name=empty");
    const empty = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="partner-harbor"]')!;
      const control = document.querySelector<HTMLElement>('[data-harbor-control="talk"]')!;
      return {
        name: root.dataset.partnerName ?? "",
        controlLabel: control.getAttribute("aria-label") ?? "",
        text: control.textContent?.trim() ?? "",
        truncated: (() => {
          const label = control.querySelector<HTMLElement>("span")!;
          return label.scrollWidth > label.clientWidth;
        })(),
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(empty.name).toBe("小鲸鱼");
    expect(empty.controlLabel).toBe("和小鲸鱼聊聊");
    expect(empty.text).toBe("和小鲸鱼聊聊");
    expect(empty.truncated).toBe(false);
    expect(empty.pageOverflow).toBeLessThanOrEqual(0);
  });

  test("三维初始化失败时回退到手绘港湾并保留三个入口", async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        id: string,
        ...rest: unknown[]
      ): RenderingContext | null {
        // The WebGL2 probe succeeds, so the lazy scene loads, but the renderer cannot
        // initialise against this stub and must fail over to the SVG harbour.
        if (id === "webgl2") {
          return { getExtension: () => null } as unknown as WebGL2RenderingContext;
        }
        if (id === "webgl" || id === "experimental-webgl") return null;
        return Reflect.apply(original, this, [id, ...rest]) as RenderingContext | null;
      } as typeof original;
    });
    await openHarbor(page);
    const root = page.getByTestId("partner-harbor");
    await expect(root).toHaveAttribute("data-scene-state", "fallback", { timeout: 20_000 });
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.getByTestId("harbor-fallback")).toBeVisible();
    await expect(root.locator("em")).toHaveText("手绘版");
    await expect(root.locator('[role="status"]')).toContainText("三维港湾暂时无法显示");

    for (const target of ["talk", "settings", "memory"] as const) {
      await page.locator(`[data-harbor-control="${target}"]`).click();
      const immediate = await feedbackSnapshot(page);
      expect(immediate[target]).toBe("true");
      for (const other of HARBOR_TARGETS.filter((item) => item !== target)) {
        expect(immediate[other]).toBe("false");
      }
    }
    await expect.poll(() => controlLog(page)).toEqual(["talk", "settings", "memory"]);
  });

  test("运行中 WebGL 上下文丢失自动切到手绘港湾", async ({ page }) => {
    await openReady(page);
    await page.evaluate(() => {
      document
        .querySelector("canvas[data-harbor-canvas]")
        ?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    const root = page.getByTestId("partner-harbor");
    await expect(root).toHaveAttribute("data-scene-state", "fallback");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.getByTestId("harbor-fallback")).toBeVisible();
    await expect(root.locator('[role="status"]')).toContainText("三维画面已中断");
    await page.locator('[data-harbor-control="memory"]').click();
    await expect.poll(() => controlLog(page)).toEqual(["memory"]);
  });
});

test.describe("partner harbour · 手机触屏", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("390 与 375 宽触屏：约 360×230 构图、≥44 触控目标、点按与空点准确", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openReady(page);

    const root = page.getByTestId("partner-harbor");
    const frame = await root.boundingBox();
    expect(frame).not.toBeNull();
    expect(frame!.width).toBeLessThanOrEqual(390);
    expect(frame!.width).toBeGreaterThanOrEqual(300);
    expect(frame!.width / frame!.height).toBeGreaterThan(1.5);
    expect(frame!.width / frame!.height).toBeLessThan(1.62);

    const chrome = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-harbor-control]")].map((control) => {
        const style = getComputedStyle(control);
        const box = control.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          radius: style.borderRadius,
          fontSize: parseFloat(style.fontSize),
          lineHeight: parseFloat(style.lineHeight),
          id: control.dataset.harborControl ?? "",
        };
      }),
    );
    expect(chrome.map((item) => item.id)).toEqual(["settings", "talk", "memory"]);
    for (const control of chrome) expectChrome(control);

    // Every target is reachable by finger at the projected position of its object.
    const scene = await readScene(page);
    const tapped: HarborTarget[] = [];
    for (const target of HARBOR_TARGETS) {
      const point = scene.px[target];
      await page.touchscreen.tap(point.x, point.y);
      await expect
        .poll(() => feedbackSnapshot(page), { timeout: 1000 })
        .toMatchObject({
          [target]: "true",
        });
      await expect(page.locator(`[data-harbor-control="${target}"]`)).toBeFocused();
      tapped.push(target);
      await expect.poll(() => controlLog(page)).toEqual([...tapped]);
    }
    await expect.poll(async () => (await feedbackSnapshot(page)).memory).toBe("false");

    // Empty sky and open water do nothing on touch either.
    const before = await logText(page);
    await page.touchscreen.tap(
      scene.frame.x + scene.frame.width * 0.52,
      scene.frame.y + scene.frame.height * 0.9,
    );
    await page.touchscreen.tap(
      scene.frame.x + scene.frame.width * 0.5,
      scene.frame.y + scene.frame.height * 0.06,
    );
    await page.waitForTimeout(150);
    expect(await logText(page)).toBe(before);

    // No horizontal overflow at 390 or 375.
    for (const width of [390, 375]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      const resized = await root.boundingBox();
      expect(resized).not.toBeNull();
      expect(resized!.x).toBeGreaterThanOrEqual(0);
      expect(resized!.x + resized!.width).toBeLessThanOrEqual(width);
      expect(resized!.width / resized!.height).toBeGreaterThan(1.5);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("partner harbour · 降级与可访问", () => {
  test("WebGL 不可用时显示原创 SVG 港湾，三个入口和图文替代都可用", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        id: string,
        ...rest: unknown[]
      ): RenderingContext | null {
        if (id === "webgl" || id === "webgl2" || id === "experimental-webgl") return null;
        return Reflect.apply(original, this, [id, ...rest]) as RenderingContext | null;
      } as typeof original;
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openHarbor(page);

    const root = page.getByTestId("partner-harbor");
    await expect(root).toHaveAttribute("data-scene-state", "fallback");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(root.locator("iframe")).toHaveCount(0);
    await expect(root.locator("img")).toHaveCount(0);
    await expect(page.getByTestId("harbor-canvas")).toHaveCount(0);
    await expect(root.locator("em")).toHaveText("手绘版");
    await expect(root.locator('[role="status"]')).toContainText("无法显示三维画面");

    // Original vector artwork: many drawn paths, never an embedded bitmap.
    const art = page.getByTestId("harbor-fallback").locator("svg");
    await expect(art).toBeVisible();
    await expect(art).toHaveAttribute("role", "img");
    const label = (await art.getAttribute("aria-label")) ?? "";
    expect(label).toContain("阿屿的学习港湾");
    expect(label).toContain("鲸鱼");
    expect(label).toContain("记忆瓶");
    expect(await art.locator("path, polygon, ellipse, circle, rect, line").count()).toBeGreaterThan(
      40,
    );
    await expect(art.locator("image")).toHaveCount(0);

    // Invisible pointer shortcuts sit over the illustrated whale, house and bottle.
    const hotspots = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-harbor-hotspot]")].map((node) => {
        const box = node.getBoundingClientRect();
        return {
          id: node.dataset.harborHotspot ?? "",
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
        };
      }),
    );
    expect(hotspots.map((item) => item.id)).toEqual(["settings", "talk", "memory"]);
    const expected: HarborTarget[] = [];
    for (const hotspot of hotspots) {
      await page.mouse.click(hotspot.x, hotspot.y);
      expected.push(hotspot.id as HarborTarget);
      await expect(page.locator(`[data-harbor-control="${hotspot.id}"]`)).toBeFocused();
      await expect.poll(() => controlLog(page)).toEqual([...expected]);
    }

    // The three text buttons remain an equivalent entry.
    for (const target of ["talk", "settings", "memory"] as const) {
      await page.locator(`[data-harbor-control="${target}"]`).click();
      expected.push(target);
      await expect.poll(() => controlLog(page)).toEqual([...expected]);
    }

    // Sky in the static picture is not interactive.
    const before = await logText(page);
    const frame = await root.boundingBox();
    expect(frame).not.toBeNull();
    await page.mouse.click(frame!.x + frame!.width * 0.5, frame!.y + frame!.height * 0.06);
    await page.waitForTimeout(120);
    expect(await logText(page)).toBe(before);
    expect(errors).toEqual([]);
  });

  test("手机 375 宽降级画面同样完整且入口可点", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        id: string,
        ...rest: unknown[]
      ): RenderingContext | null {
        if (id === "webgl" || id === "webgl2" || id === "experimental-webgl") return null;
        return Reflect.apply(original, this, [id, ...rest]) as RenderingContext | null;
      } as typeof original;
    });
    await openHarbor(page);
    const root = page.getByTestId("partner-harbor");
    await expect(root).toHaveAttribute("data-scene-state", "fallback");
    await expect(page.getByTestId("harbor-fallback").locator("svg")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
    const frame = await root.boundingBox();
    expect(frame).not.toBeNull();
    expect(frame!.width).toBeLessThanOrEqual(375);
    for (const target of ["talk", "settings", "memory"] as const) {
      const control = page.locator(`[data-harbor-control="${target}"]`);
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await control.click();
    }
    await expect.poll(() => controlLog(page)).toEqual(["talk", "settings", "memory"]);
  });
});
