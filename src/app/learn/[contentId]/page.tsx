import { BrowseBack } from "@/components/browse-back";
import { safeBrowseReturn } from "@/lib/browse-return";
import { ContentFeedback } from "@/components/content-feedback";
import Link from "next/link";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { learningEntry, withdrawnLearningEntry } from "@/lib/server/learning-store";
import { ArrowUpRight } from "lucide-react";
import type { ReactElement } from "react";
import styles from "../learn.module.css";
export const dynamic = "force-dynamic";
export default async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ contentId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const { contentId } = await params,
    entry = learningEntry(contentId) ?? withdrawnLearningEntry(contentId);
  if (!entry) notFound();
  const content = entry.content;
  const filters = await searchParams;
  const fromPrep = filters.from === "prep" && /^[0-9a-f-]{36}$/.test(filters.goal ?? "");
  const back = fromPrep
    ? `/me/preparation?goal=${filters.goal}&view=roadmap${/^[0-9a-f-]{36}$/.test(filters.stage ?? "") ? `&stage=${filters.stage}` : ""}`
    : safeBrowseReturn(filters.returnTo, "/learn");
  return (
    <AppShell activePage="learn">
      <div className={styles.readingPage}>
        <BrowseBack
          href={back}
          label={
            fromPrep
              ? "返回备考路线"
              : back.startsWith("/me/schedule")
                ? "返回我的日程"
                : "返回学习资源"
          }
        />
        <article className={styles.readingPanel}>
          {entry.status === "withdrawn" && (
            <p role="status" className={styles.withdrawnNotice}>
              该资料已撤回，当前显示归档内容。
            </p>
          )}
          <h1 className={styles.readingTitle}>{content.title}</h1>
          <p className={`${styles.readingMeta} detail-intro`}>
            {content.author}
            {content.disposition !== "现行" ? ` · ${content.disposition}` : ""}
          </p>
          {content.sourceType === "非官方参考" && (
            <p role="note" className={styles.sourceNotice}>
              {content.url.startsWith("/")
                ? "本站原创学习材料 · AI辅助编写"
                : "非官方参考 · 查看原始来源了解适用范围。"}
            </p>
          )}
          <div className={styles.readingBody}>
            <p>{content.scope}</p>
            {content.summary && <p className={styles.readingSummary}>{content.summary}</p>}
            <p id="learning-content" className={styles.readingBody}>
              {content.text}
            </p>
          </div>
          <p className={styles.readingMeta}>
            {CATEGORY_LABELS[content.category]} · {content.region} · {content.edition || "通用资料"}{" "}
            · {content.subject || "通用科目"} · {content.studyStage}阶段
          </p>
          <p className={styles.readingMeta}>
            形式：{content.format} · {content.language} · {content.fee}
          </p>
          <div className={styles.readingActions}>
            {!content.url.startsWith("/") && (
              <a
                className={styles.externalLink}
                href={content.url}
                target="_blank"
                rel="noreferrer"
              >
                访问原站 ↗
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            )}
            {content.kind === "resource" &&
              content.permission !== "仅链接" &&
              entry.status === "published" &&
              content.disposition === "现行" && (
                <Link className="button-primary" href={`/practice?resource=${entry.id}`}>
                  练 5 题
                </Link>
              )}
            {content.kind === "school" && entry.status !== "withdrawn" && (
              <Link className={styles.secondaryLink} href={`/tasks/new?reference=${entry.id}`}>
                以原始高校细则建立通用材料审查任务
              </Link>
            )}
          </div>
          <ContentFeedback id={entry.id} />
        </article>
      </div>
    </AppShell>
  );
}
