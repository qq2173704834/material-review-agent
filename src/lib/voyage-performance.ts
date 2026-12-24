export interface VoyageFrameQuality {
  lowSince: number | null;
  degraded: boolean;
}

export type VoyageFrameAction = "none" | "reduce-resolution" | "fallback";

export function updateVoyageFrameQuality(
  state: VoyageFrameQuality,
  time: number,
  fps: number,
): { state: VoyageFrameQuality; action: VoyageFrameAction } {
  if (!Number.isFinite(time) || !Number.isFinite(fps) || fps < 0) return { state, action: "none" };
  if (fps >= 24) return { state: { ...state, lowSince: null }, action: "none" };

  const lowSince = state.lowSince ?? time;
  if (time - lowSince < 3000) return { state: { ...state, lowSince }, action: "none" };
  if (state.degraded) return { state: { lowSince: time, degraded: true }, action: "fallback" };
  return { state: { lowSince: time, degraded: true }, action: "reduce-resolution" };
}
