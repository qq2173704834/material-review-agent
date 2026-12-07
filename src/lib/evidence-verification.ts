import type { ReviewCheckEvidence, MaterialContentSegment } from "../domain/review";

/** Compare the stored citation with the parsed segment of the cited material version. */
export function hasExactEvidence(
  evidence: ReviewCheckEvidence,
  material: {
    id: string;
    version: number;
    segments: Pick<MaterialContentSegment, "segmentIndex" | "text">[];
  },
): boolean {
  return (
    material.id === evidence.materialId &&
    material.version === evidence.materialVersion &&
    evidence.segmentIndex !== undefined &&
    !!evidence.quotedText.trim() &&
    material.segments.some(
      (s) => s.segmentIndex === evidence.segmentIndex && s.text.includes(evidence.quotedText),
    )
  );
}
