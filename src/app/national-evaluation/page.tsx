import Link from "next/link";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

export default async function NationalEvaluationPage(): Promise<ReactElement> {
  let report = "本批尚未生成评测报告。";
  try {
    report = await readFile(join(process.cwd(), "docs/national/review/B9/质量评测报告.md"), "utf8");
  } catch {
    // A clean checkout has no report until the evaluation command is run.
  }
  return (
    <main className="min-h-screen bg-[#F7F5FF] px-4 py-8 text-[#1F1B3A] sm:px-7">
      <article className="mx-auto max-w-4xl rounded-2xl border border-[#E7E2FA] bg-white p-5 sm:p-8">
        <Link
          className="text-sm font-medium text-[#6D4FD8] underline-offset-4 hover:underline"
          href="/about/judges"
        >
          ← 返回评审导览
        </Link>
        <h1 className="mt-5 text-2xl font-bold">材料与练习质量评测</h1>
        <pre className="mt-5 whitespace-pre-wrap break-words font-sans text-sm leading-7 text-[#3B3558]">
          {report}
        </pre>
      </article>
    </main>
  );
}
