import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  HARBOR_COMPOSITION,
  HARBOR_EXPECTED_ANCHORS,
  HARBOR_FALLBACK_REACHES,
  HARBOR_HOTSPOT_ORDER,
  HARBOR_MOTION,
  HARBOR_TARGETS,
} from "../../src/components/partner-harbor/harbor-targets.ts";

const root = new URL("../../src/components/partner-harbor/", import.meta.url);

test("r6-C v3 composition constants match the confirmed third revision", () => {
  assert.equal(HARBOR_COMPOSITION.aspect, 718 / 419);
  assert.equal(HARBOR_COMPOSITION.horizon, 0.34);
  assert.equal(HARBOR_COMPOSITION.whaleVisibleWidth, 0.32);
  assert.equal(HARBOR_COMPOSITION.whaleWaterline, 0.76);
  assert.equal(HARBOR_COMPOSITION.islandVisibleWidth, 0.37);
  assert.equal(HARBOR_COMPOSITION.roofTopWhitespace, 0.17);
  assert.deepEqual(HARBOR_COMPOSITION.bottleCenter, { x: 0.51, y: 0.78 });
});

test("r6-C projected anchors and hotspots stay within 3% of the v3 targets", () => {
  assert.deepEqual([...HARBOR_TARGETS], ["talk", "memory", "settings"]);
  assert.deepEqual([...HARBOR_HOTSPOT_ORDER], ["settings", "talk", "memory"]);
  const expected = {
    talk: { x: 0.24, y: 0.62 },
    settings: { x: 0.68, y: 0.32 },
    memory: { x: 0.51, y: 0.78 },
  };
  for (const target of HARBOR_TARGETS) {
    const actual = HARBOR_EXPECTED_ANCHORS[target];
    assert.ok(Math.abs(actual.x - expected[target].x) <= 0.03, `${target} x`);
    assert.ok(Math.abs(actual.y - expected[target].y) <= 0.03, `${target} y`);
    const reach = HARBOR_FALLBACK_REACHES[target];
    assert.ok(
      actual.x >= reach.left && actual.x <= reach.left + reach.width,
      `${target} anchor inside hotspot x`,
    );
    assert.ok(
      actual.y >= reach.top && actual.y <= reach.top + reach.height,
      `${target} anchor inside hotspot y`,
    );
  }
});

test("r6-C motion timing and amplitude stay inside the motion budget", () => {
  const pitch = (20 * Math.PI) / 180;
  const halfWidth = 5.35;
  const halfHeight = halfWidth / (718 / 419);
  const fraction = (HARBOR_MOTION.whaleFloatAmplitudeWorld * Math.cos(pitch)) / (2 * halfHeight);
  assert.ok(fraction <= 0.01, "whale breathing <= 1% of sea height");
  assert.equal(HARBOR_MOTION.whaleFloatPeriodMs, 4000);
  assert.equal(HARBOR_MOTION.bottlePeriodMs, 6000);
  assert.equal(+((HARBOR_MOTION.bottleSwayRadians * 180) / Math.PI).toFixed(0), 2);
  assert.equal(HARBOR_MOTION.gazeMs, 160);
  assert.equal(HARBOR_MOTION.turnMs, 320);
  assert.equal(+((HARBOR_MOTION.turnRadians * 180) / Math.PI).toFixed(0), 6);
  assert.equal(HARBOR_MOTION.nodMs, 560);
  assert.equal(HARBOR_MOTION.bubbleMs, 620);
  assert.equal(HARBOR_MOTION.pulseMs, 180);
  assert.equal(HARBOR_MOTION.feedbackMs, 160);
});

test("r6-C reuse backdrop is the pure sea plate, with no full design-image overlay", () => {
  const backdrop = readFileSync(new URL("harbor-backdrop.tsx", root), "utf8");
  assert.match(backdrop, /harbor-sea\.webp/);
  assert.match(backdrop, /seaBackground\.src/);
  assert.ok(!/https?:\/\/|\.png|\.jpg|data:image/.test(backdrop));
  const component = readFileSync(new URL("partner-harbor.tsx", root), "utf8");
  assert.ok(!/backgroundImage|url\(/.test(component));
  assert.ok(
    component.indexOf('data-harbor-control="talk"') <
      component.indexOf('data-harbor-control="memory"'),
  );
  assert.ok(
    component.indexOf('data-harbor-control="memory"') <
      component.indexOf('data-harbor-control="settings"'),
  );
});
