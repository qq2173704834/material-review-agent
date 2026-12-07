import { expect, type APIRequestContext } from "@playwright/test";
import { createReviewPdf } from "./pdf-fixture";
export async function uploadNationalMaterial(
  request: APIRequestContext,
  path: string,
  kind: string,
  value: string,
): Promise<void> {
  const parts = kind === "pair" ? value.split("|") : value ? [value] : [];
  for (const [i, part] of parts.entries()) {
    const ext = kind === "csv" ? "csv" : kind === "pdf" ? "pdf" : "txt";
    const buffer =
      ext === "pdf"
        ? createReviewPdf(part.split(",").map((s) => (s === "scan" ? "scan" : "text")))
        : kind === "bytes"
          ? Buffer.alloc(Number(part), 65)
          : Buffer.from(part);
    const uploaded = await request.post(path + "/materials", {
      multipart: {
        files: {
          name: "材料" + i + "." + ext,
          mimeType: ext === "pdf" ? "application/pdf" : ext === "csv" ? "text/csv" : "text/plain",
          buffer,
        },
      },
    });
    expect(uploaded.ok()).toBeTruthy();
  }
}
