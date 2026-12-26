import Link from "next/link";
import { ArrowLeft, FileChartColumn } from "lucide-react";
import styles from "./evaluation.module.css";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

interface ReportBlock {
  kind: "text" | "table";
  content: string;
}

function reportBlocks(report: string): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  for (const line of report.split("\n")) {
    const kind = /^\s*\|/.test(line) ? "table" : "text";
    const current = blocks.at(-1);
    if (current?.kind === kind) current.content += `\n${line}`;
    else blocks.push({ kind, content: line });
  }
  return blocks;
}

export default async function NationalEvaluationPage(): Promise<ReactElement> {
  let report = "本批尚未生成评测报告。";
  try {
    report = await readFile(join(process.cwd(), "docs/national/review/B9/质量评测报告.md"), "utf8");
  } catch {
    // A clean checkout has no report until the evaluation command is run.
  }
  return (
    <main className="min-h-screen bg-[#F7F5FF] px-4 py-8 text-[#1F1B3A] sm:px-7">
      <article className={`${styles.report} ${styles.evaluation} mx-auto`}>
        <Link className={styles.backLink} href="/about/judges">
          <ArrowLeft aria-hidden="true" />
          返回评审导览
        </Link>
        <h1 className={styles.heading}>
          <FileChartColumn aria-hidden="true" />
          材料与练习质量评测
        </h1>
        <div className={styles.reportContent}>
          {reportBlocks(report).map((block, index) => (
            <pre
              key={index}
              className={block.kind === "table" ? styles.reportTable : styles.reportBody}
            >
              {block.content}
            </pre>
          ))}
        </div>
      </article>
    </main>
  );
}
