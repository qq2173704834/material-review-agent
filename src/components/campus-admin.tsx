"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, CircleDashed, GraduationCap } from "lucide-react";
import type { CampusNotice } from "@/domain/campus";
import type { ReactElement } from "react";
import styles from "./campus-admin.module.css";
interface Source {
  id: string;
  department: string;
  schoolId: string;
  url: string;
  settings?: { enabled: number; interval_hours: number };
  run?: { last_success: string; error: string; next_run: number };
}
export function CampusAdmin(): ReactElement {
  const [sources, setSources] = useState<Source[]>([]),
    [requests, setRequests] = useState<Array<{ name: string; url: string; created_at: string }>>(
      [],
    ),
    [notices, setNotices] = useState<CampusNotice[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function load(): Promise<void> {
    const response = await fetch("/api/admin/campus");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setSources(result.sources);
    setRequests(result.requests);
    setNotices(result.notices);
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/campus", { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setSources(result.sources);
        setRequests(result.requests);
        setNotices(result.notices);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setMessage(error.message);
      });
    return () => controller.abort();
  }, []);
  async function command(body: unknown): Promise<void> {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/campus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessage(result.count === undefined ? "设置已保存" : `成功读取${result.count}篇通知`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.workbench}>
      <header>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon} aria-hidden="true">
            <GraduationCap />
          </span>
          <h1 className={styles.title}>校园来源维护</h1>
        </div>
        <p className={styles.subtitle}>
          分别维护来源采集配置、通知展示状态与学校添加申请；来源配置只影响采集，撤回才改变通知是否展示。
        </p>
      </header>
      <p role="status" className={styles.status}>
        <CircleDashed aria-hidden="true" />
        {busy ? "正在处理，请稍候…" : message || "就绪"}
      </p>
      <section className={styles.panel}>
        <h2 className={styles.sectionTitle}>官方来源与采集配置</h2>
        <div className={styles.rows}>
          {sources.map((source) => (
            <form
              key={source.id}
              className={styles.sourceCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void command({
                  action: "settings",
                  id: source.id,
                  enabled: form.get("enabled") === "on",
                  intervalHours: Number(form.get("interval")),
                });
              }}
            >
              <div className={styles.sourceHead}>
                <h3 className={styles.sourceName}>
                  {source.schoolId} · {source.department}
                </h3>
                <span
                  className={`${styles.state} ${source.settings?.enabled !== 0 ? styles.stateOk : ""}`}
                >
                  {source.settings?.enabled !== 0 ? (
                    <CheckCircle2 aria-hidden="true" />
                  ) : (
                    <CircleDashed aria-hidden="true" />
                  )}
                  {source.settings?.enabled !== 0 ? "定期检查已启用" : "定期检查已暂停"}
                </span>
              </div>
              <a className={styles.sourceLink} href={source.url} target="_blank" rel="noreferrer">
                {source.url}
                <ArrowUpRight aria-hidden="true" />
              </a>
              <p className={styles.rowFoot}>
                最近成功：{source.run?.last_success || "尚无运行记录"} · {source.run?.error || ""}
              </p>
              <div className={styles.sourceForm}>
                <label className={styles.checkLabel}>
                  <input
                    name="enabled"
                    type="checkbox"
                    defaultChecked={source.settings?.enabled !== 0}
                  />
                  启用定期检查
                </label>
                <label className={styles.checkLabel}>
                  间隔小时
                  <input
                    name="interval"
                    type="number"
                    min={6}
                    max={168}
                    defaultValue={source.settings?.interval_hours || 6}
                    className={styles.numberField}
                  />
                </label>
                <button disabled={busy} className={`${styles.button} ${styles.primaryButton}`}>
                  保存配置
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={styles.button}
                  onClick={() => void command({ action: "collect", id: source.id })}
                >
                  检查此来源
                </button>
              </div>
            </form>
          ))}
        </div>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.sectionTitle}>通知状态维护</h2>
        <div className={styles.rows}>
          {notices.map((notice) => (
            <article key={notice.id} className={styles.noticeRow}>
              <span className={styles.rowMain}>{notice.title}</span>
              <span
                className={`${styles.state} ${notice.withdrawn ? styles.stateWarn : styles.stateOk}`}
              >
                {notice.withdrawn ? (
                  <CircleDashed aria-hidden="true" />
                ) : (
                  <CheckCircle2 aria-hidden="true" />
                )}
                {notice.withdrawn ? "已撤回" : "展示中"}
              </span>
              <button
                disabled={busy}
                className={`${styles.button} ${notice.withdrawn ? "" : styles.dangerButton} ${styles.dangerGap}`}
                onClick={() =>
                  void command({ action: "moderate", id: notice.id, withdrawn: !notice.withdrawn })
                }
              >
                {notice.withdrawn ? "恢复展示" : "撤回通知"}
              </button>
            </article>
          ))}
          {!notices.length && <p className={styles.emptyHint}>暂无通知记录。</p>}
        </div>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.sectionTitle}>学校添加申请</h2>
        <div className={styles.rows}>
          {requests.map((request, index) => (
            <p key={index} className={styles.requestRow}>
              <span className={styles.rowTitle}>{request.name}</span>
              {request.url ? (
                <a
                  href={request.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.requestLink}
                >
                  {request.url}
                  <ArrowUpRight aria-hidden="true" />
                </a>
              ) : (
                <span className={styles.emptyHint}>未提供官网</span>
              )}
              <span className={styles.rowMeta}>{request.created_at.slice(0, 10)}</span>
            </p>
          ))}
          {!requests.length && <p className={styles.emptyHint}>暂无学校添加申请。</p>}
        </div>
      </section>
    </div>
  );
}
