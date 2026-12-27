// Shared identifiers for the three interactive corners of the harbour.
// The 3D stage, the SVG fallback and the DOM action bar all speak this vocabulary.

export type HarborTarget = "talk" | "settings" | "memory";

/** Reading order of the action bar below the sea: whale, bottle, book house. */
export const HARBOR_TARGETS: readonly HarborTarget[] = ["talk", "memory", "settings"];

/** Painting order for pointer-only hotspots; non-overlapping in the v3 design. */
export const HARBOR_HOTSPOT_ORDER: readonly HarborTarget[] = ["settings", "talk", "memory"];

export interface HarborReach {
  /** Left edge as a fraction of the sea canvas width, 0..1. */
  left: number;
  /** Top edge as a fraction of the sea canvas height, 0..1. */
  top: number;
  /** Width as a fraction of the sea canvas width, 0..1. */
  width: number;
  /** Height as a fraction of the sea canvas height, 0..1. */
  height: number;
}

// Measured from the confirmed v3 design (sea canvas only, excluding the action bar).
// These transparent regions cover the paper-hat whale, the orange-roofed study and
// the glass memory bottle; they carry no text.
export const HARBOR_FALLBACK_REACHES: Record<HarborTarget, HarborReach> = {
  talk: { left: 0.08, top: 0.4, width: 0.32, height: 0.4 },
  settings: { left: 0.53, top: 0.1, width: 0.33, height: 0.46 },
  memory: { left: 0.43, top: 0.64, width: 0.16, height: 0.3 },
};

// Camera anchors calibrated against the v3 rendered composition (0..1 of the sea canvas).
export const HARBOR_EXPECTED_ANCHORS: Record<HarborTarget, { x: number; y: number }> = {
  talk: { x: 0.24, y: 0.62 },
  settings: { x: 0.68, y: 0.32 },
  memory: { x: 0.51, y: 0.78 },
};

// The v3 composition measured on harbor-v3-1440.png (719x420 sea canvas).
export const HARBOR_COMPOSITION = {
  aspect: 718 / 419,
  horizon: 0.34,
  whaleVisibleWidth: 0.32,
  whaleWaterline: 0.76,
  islandVisibleWidth: 0.37,
  roofTopWhitespace: 0.17,
  bottleCenter: { x: 0.51, y: 0.78 },
} as const;

// Orthographic 20-degree pitch: 1 world unit of vertical travel is
// cos(20 deg) / (2 * 5.35 / (718/419)) ~= 0.1505 of the canvas height.
export const HARBOR_MOTION = {
  whaleBaseX: -2.78,
  whaleBaseY: 0.82,
  whaleBaseZ: 1.4,
  whaleScale: 2.29,
  whaleFloatPeriodMs: 4000,
  whaleFloatAmplitudeWorld: 0.055, // 0.83% of the sea canvas height (<= 1%)
  whaleTailPeriodMs: 2400,
  bottleBaseX: 0.107,
  bottleBaseY: 0.65,
  bottleBaseZ: 3.95,
  bottleScale: 1.9,
  bottlePeriodMs: 6000,
  bottleFloatAmplitudeWorld: 0.046,
  bottleTilt: -0.244, // ~ -14 degrees, clockwise in screen space
  bottleSwayRadians: 0.0349, // +/- 2 degrees
  gazeMs: 160,
  turnMs: 320,
  turnRadians: 0.1047, // 6 degrees
  nodMs: 560,
  bubbleMs: 620,
  pulseMs: 180,
  feedbackMs: 160,
} as const;
