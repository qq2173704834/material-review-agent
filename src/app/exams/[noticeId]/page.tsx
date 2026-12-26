import {
  examTimeline,
  reviewedExamDates,
  formatExamPoint,
  missingExamTimeLabel,
} from "@/lib/exam-timeline";
import { BrowseBack } from "@/components/browse-back";
import { safeBrowseReturn } from "@/lib/browse-return";
import type { ReactElement } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ExamStatus, RegistrationDeadline } from "@/components/registration-deadline";
import { ExamCategoryIcon } from "@/components/exams/exam-category-icon";
import { requestTime } from "@/lib/server/request-time";
import { ExamActions } from "@/components/exam-actions";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import { sessionAccount } from "@/lib/server/account-auth";
import { favorites, notice, publishedHistory } from "@/lib/server/exam-store";
import { examCatalogState } from "@/lib/server/catalog-state";
import { ArrowUpRight } from "lucide-react";
import styles from "@/components/exams/exam-center.module.css";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ noticeId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const { noticeId } = await params;
  const now = await requestTime();
  const item = notice(noticeId);
  if (!item) notFound();
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  const saved = account ? favorites(account.id).some((f) => f.id === noticeId) : false;
  const lifecycle = examCatalogState(item.content.category, item.content.region);
  const content =
    lifecycle.blocked && item.content.disposition === "正常"
      ? { ...item.content, disposition: "待核实" as const }
      : item.content;
  const timeline = examTimeline(content);
  const dateReference = reviewedExamDates(content);
  const back = safeBrowseReturn((await searchParams).returnTo, "/exams");
  const history = publishedHistory(noticeId).filter((v) => v.version <= item.version);
  return (
    <AppShell activePage="exams">
      <div className={styles.page}>
        <BrowseBack href={back} label={back.startsWith("/me") ? "返回我的考试" : "返回考试中心"} />
        <article className={styles.readingPanel}>
          <header className={styles.readingHeader}>
            <div className={styles.readingMetaRow}>
              <ExamCategoryIcon category={content.category} size={64} />
              <div>
                <p className={styles.readingSource}>
                  {CATEGORY_LABELS[content.category]} · {content.region} · {content.edition} ·{" "}
                  {content.stage}
                </p>
                <p className={styles.readingSource}>
                  {content.organizer} · 发布：{content.publishedAt || "待核实"}
                </p>
              </div>
            </div>
            <h1 className={styles.readingTitle}>{content.title}</h1>
            {lifecycle.evidence.length > 0 && (
              <div className={styles.noticeCallout}>
                <p className="detail-intro">
                  {lifecycle.label}；下方保留原公告历史，不据旧安排确认当前可报名。
                </p>
                {lifecycle.evidence.map((entry) => (
                  <Link key={entry.id} className="mr-3 underline" href={`/learn/${entry.id}`}>
                    {entry.content.title}
                  </Link>
                ))}
              </div>
            )}
            {content.categories?.length ||
            content.levels?.length ||
            content.subjects?.length ||
            content.languages?.length ||
            content.examForms?.length ? (
              <p className={`${styles.readingSource} detail-intro`}>
                {[
                  content.categories?.length
                    ? `适用考试：${[...new Set([content.category, ...content.categories])].map((id) => CATEGORY_LABELS[id]).join("、")}`
                    : "",
                  content.levels?.length ? `等级：${content.levels.join("、")}` : "",
                  content.subjects?.length ? `科目：${content.subjects.join("、")}` : "",
                  content.languages?.length ? `语种：${content.languages.join("、")}` : "",
                  content.examForms?.length ? `形式：${content.examForms.join("、")}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <div className={styles.readingStatus}>
              <ExamStatus
                title={content.title}
                disposition={content.disposition}
                timeline={timeline}
                stage={content.stage}
                initialNow={now}
              />
              <RegistrationDeadline
                disposition={content.disposition}
                timeline={timeline}
                stage={content.stage}
                initialNow={now}
              />
            </div>
            <a
              href={item.canonical_url}
              target="_blank"
              rel="noreferrer"
              className={styles.externalLink}
            >
              查看官方原文
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
            <div className={styles.readingActions}>
              <Link
                className={styles.primaryLink}
                href={`/me?newCategory=${content.category}&noticeId=${item.id}#goals`}
              >
                设为我的考试目标并准备材料
              </Link>
              <Link className={styles.secondaryLink} href={`/learn?category=${content.category}`}>
                查看该考试的学习资料 →
              </Link>
            </div>
          </header>
          <section aria-label="考试日程" className={styles.readingSection}>
            <h2 className={styles.sectionHeading}>考试日程</h2>
            {timeline.length > 0 ? (
              <ol className={styles.timeline}>
                {timeline.map((point) => (
                  <li key={point.label} className={styles.timelineItem}>
                    <h3 className={styles.timelineLabel}>{point.label}</h3>
                    <p className={styles.timelineValue}>
                      {point.value ? formatExamPoint(point) : missingExamTimeLabel(point)}
                    </p>
                    {point.value.length === 10 && (
                      <p className={styles.timelineNote}>具体时刻见原文</p>
                    )}
                    {point.quote && (
                      <details className={styles.timelineNote}>
                        <summary className={styles.summaryTrigger}>查看时间依据</summary>
                        <blockquote className={styles.timelineQuote}>{point.quote}</blockquote>
                      </details>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.readingSource}>本公告未列具体日程，可查看原文中的相关安排。</p>
            )}
            {dateReference && (
              <div className={styles.readingSource}>
                {dateReference.note && <p className="mb-2">{dateReference.note}</p>}
                <a
                  href={dateReference.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.externalLink}
                >
                  日程来源：{dateReference.sourceTitle} ↗
                </a>
              </div>
            )}
            <ExamActions id={item.id} saved={saved} />
          </section>
          <section className={styles.readingSection}>
            <h2 className={styles.sectionHeading}>公告摘要</h2>
            <p className={styles.readingText}>
              {content.summary || "未提供摘要，请阅读下方原文。"}
            </p>
            <p className={styles.readingText}>
              {content.audience || "资格条件尚未整理，不能据此判断个人是否符合。"}
            </p>
          </section>
          {content.attachments.length > 0 && (
            <section className={styles.readingSection}>
              <h2 className={styles.sectionHeading}>相关附件</h2>
              <div className={styles.attachmentList}>
                {content.attachments.map((attachment) => (
                  <a
                    key={attachment.url}
                    href={attachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.attachmentLink}
                  >
                    {attachment.name} ↗
                  </a>
                ))}
              </div>
            </section>
          )}
          <details>
            <summary className={styles.summaryTrigger}>
              {content.textScope === "摘录" ? "公告摘录" : "公告正文"}
            </summary>
            <pre className={styles.rawText}>{content.text}</pre>
          </details>
          {history.length > 1 && (
            <details>
              <summary className={styles.summaryTrigger}>公告更新记录</summary>
              {history.map((v) => (
                <div className="my-3" key={v.version}>
                  <p className={styles.readingSource}>
                    更新于{v.created_at.slice(0, 10)} · {v.content.title}
                  </p>
                  <pre className={styles.rawText}>{v.content.text}</pre>
                </div>
              ))}
            </details>
          )}
          {content.relatedId && (
            <Link href={`/exams/${content.relatedId}`} className={styles.externalLink}>
              查看关联原公告 / 更正公告
            </Link>
          )}
        </article>
      </div>
    </AppShell>
  );
}
