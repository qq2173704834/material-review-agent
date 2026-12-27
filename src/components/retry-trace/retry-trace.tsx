import { History, Clock3, ClipboardList, ArchiveX } from "lucide-react";
import type { ReactElement } from "react";
import type { RetryTrace, RetryTraceEntry } from "@/lib/retry-trace";
import styles from "./retry-trace.module.css";

const shanghaiDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function comparison(entry: Exclude<RetryTraceEntry, { status: "deleted" }>): string {
  const labels = [
    entry.differentTopicCount ? entry.differentTopicCount + " 题主题不同" : "同主题",
    entry.differentResourceCount ? entry.differentResourceCount + " 题资料不同" : "同资料",
  ];
  if (entry.revisedResourceCount) labels.push(entry.revisedResourceCount + " 题资料版本不同");
  return labels.join(" · ");
}

function Batch({ entry }: { entry: RetryTraceEntry }): ReactElement {
  const submitted = entry.status === "submitted";
  const time = submitted ? entry.submittedAt : entry.createdAt;
  const Icon = submitted ? ClipboardList : entry.status === "deleted" ? ArchiveX : Clock3;
  return (
    <div className={styles.batch}>
      <div>
        <time dateTime={new Date(time).toISOString()}>
          {shanghaiDate.format(time)} {submitted ? "交卷" : "创建"}
        </time>
        {entry.status !== "deleted" && <p>{comparison(entry)}</p>}
      </div>
      <span className={styles.outcome} data-submitted={submitted}>
        <Icon size={18} aria-hidden="true" />
        {entry.status === "deleted"
          ? "记录已删除"
          : entry.status === "pending"
            ? entry.questionCount + " 题 · 未交卷"
            : entry.questionCount + " 题 · 答对 " + entry.correctCount + " 题"}
      </span>
    </div>
  );
}

export function RetryTraceSummary({ trace }: { trace: RetryTrace }): ReactElement {
  const entries = trace.status === "ready" ? trace.entries : [];
  const [latest, ...earlier] = entries;
  return (
    <section className={styles.trace} aria-labelledby="retry-trace-title">
      <h2 id="retry-trace-title">
        <History size={20} aria-hidden="true" />
        后续练习
      </h2>
      {trace.status === "unavailable" ? (
        <p>练习记录暂时无法读取，请刷新重试。</p>
      ) : !latest ? (
        <p>暂无可核对的后续练习记录。</p>
      ) : (
        <>
          <Batch entry={latest} />
          {earlier.length > 0 && (
            <details>
              <summary>查看更早的 {earlier.length} 次练习</summary>
              {earlier.map((entry, index) => (
                <Batch key={index} entry={entry} />
              ))}
            </details>
          )}
          <p className={styles.note}>最多显示 10 次，未交卷不计成绩。</p>
        </>
      )}
    </section>
  );
}
