"use client";

import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Headphones,
  History,
  Info,
  NotebookPen,
  Settings2,
  Shell,
  Sparkles,
  Waves,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from "react";
import { QuickAssessment } from "@/components/partner-assessment";
import {
  GeneralAssessmentSummary,
  GeneralQuickAssessment,
} from "@/components/partner-assessment/general";
import {
  GENERAL_ASSESSMENT_DISCLAIMER,
  type GeneralAssessmentResult,
} from "@/lib/partner-assessment-general";
import { MemoryBay } from "@/components/partner-memory";
import { PartnerHarbor } from "@/components/partner-harbor";
import {
  ASSESSMENT_DISCLAIMER,
  ASSESSMENT_DIMENSIONS,
  type AssessmentResult,
} from "@/lib/partner-assessment";
import { partnerChineseDate } from "@/lib/partner-timeline";
import {
  DEFAULT_PARTNER_NAME,
  PARTNER_TABS,
  PARTNER_TONES,
  isSafePartnerHref,
  partnerGreeting,
  partnerIsSyntheticTitle,
  partnerLatestRealMilestone,
  partnerPercent,
  resolvePartnerHomeAction,
  validatePartnerName,
  type PartnerAssessmentSummary,
  type PartnerHubProps,
  type PartnerTabId,
  type PartnerTone,
} from "./partner-hub-view";
import styles from "./partner-hub.module.css";

type ModalKind = "settings" | "basis" | "topic";

interface TopicDetail {
  topic: string;
  correct: number;
  count: number;
}

export function PartnerHub({
  accountKey,
  goalId,
  goalTitle,
  isCet6,
  nowMs,
  journey,
  topicProgress,
  totalSubmittedAnswers,
}: PartnerHubProps): ReactElement {
  const { next, milestones } = journey;
  const [trackedGoalId, setTrackedGoalId] = useState(goalId);
  const [activeTab, setActiveTab] = useState<PartnerTabId>("home");
  const [partnerName, setPartnerName] = useState(DEFAULT_PARTNER_NAME);
  const [tone, setTone] = useState<PartnerTone>("温暖陪伴");
  const [draftName, setDraftName] = useState(DEFAULT_PARTNER_NAME);
  const [draftTone, setDraftTone] = useState<PartnerTone>("温暖陪伴");
  const [nameError, setNameError] = useState<string | null>(null);
  const [openModalKind, setOpenModalKind] = useState<ModalKind | null>(null);
  const [topicDetail, setTopicDetail] = useState<TopicDetail | null>(null);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [assessmentSummary, setAssessmentSummary] = useState<PartnerAssessmentSummary | null>(null);
  const [generalSummary, setGeneralSummary] = useState<{
    goalId: string;
    result: GeneralAssessmentResult;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalOpenerRef = useRef<HTMLElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // 切换目标时清空所有旧状态，避免沿用上一目标的观察、摸底结果或弹窗。
  if (trackedGoalId !== goalId) {
    setTrackedGoalId(goalId);
    setActiveTab("home");
    setAssessmentOpen(false);
    setAssessmentSummary(null);
    setGeneralSummary(null);
    setNotice(null);
    setOpenModalKind(null);
    setTopicDetail(null);
  }

  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;
    if (openModalKind && !dialog.open) dialog.showModal();
    if (!openModalKind && dialog.open) dialog.close();
  }, [openModalKind]);

  function openModal(kind: ModalKind, opener: HTMLElement | null): void {
    modalOpenerRef.current = opener;
    if (kind === "settings") {
      setDraftName(partnerName);
      setDraftTone(tone);
      setNameError(null);
    }
    setOpenModalKind(kind);
  }

  function closeModal(): void {
    setOpenModalKind(null);
    modalRef.current?.close();
  }

  function handleModalClose(): void {
    setOpenModalKind(null);
    const opener = modalOpenerRef.current;
    modalOpenerRef.current = null;
    opener?.focus();
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === modalRef.current) closeModal();
  }

  function handleSaveSettings(): void {
    const validation = validatePartnerName(draftName);
    if (!validation.valid) {
      setNameError(validation.error);
      return;
    }
    setPartnerName(validation.value);
    setTone(draftTone);
    setNotice("本次设置仅在当前会话预览，尚未同步到已有 AI 助手或记忆管理。");
    closeModal();
  }

  function handleTalk(): void {
    window.dispatchEvent(new CustomEvent("study-assistant:open", { detail: goalId }));
    setNotice(`已打开 AI 助手对话（${goalTitle}）。`);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex: number;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % PARTNER_TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + PARTNER_TABS.length) % PARTNER_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = PARTNER_TABS.length - 1;
    else return;
    event.preventDefault();
    const target = PARTNER_TABS[nextIndex];
    if (!target) return;
    setActiveTab(target.id);
    tabRefs.current[nextIndex]?.focus();
  }

  function startAssessment(): void {
    setActiveTab("portrait");
    setAssessmentOpen(true);
    setNotice(null);
  }

  function handleAssessmentComplete(result: AssessmentResult): void {
    setAssessmentSummary({ result, goalId });
    setNotice("本次快速摸底已完成，仅在当前页面显示，未保存为正式成绩。");
  }

  function handleGeneralAssessmentComplete(result: GeneralAssessmentResult): void {
    // 旧目标迟到的结果不写入当前目标，避免跨目标串结果。
    if (result.goalId !== goalId) return;
    setGeneralSummary({ goalId, result });
    setNotice("本次快速摸底已完成，仅在当前页面显示，未保存为正式成绩。");
  }

  function handleTopicDetail(topic: TopicDetail): void {
    setTopicDetail(topic);
    openModal("topic", null);
  }

  const safeFollowupHref = isSafePartnerHref(next?.href ?? null, goalId);
  const followupLink = `/practice?goal=${encodeURIComponent(goalId)}`;
  const greeting = partnerGreeting(nowMs, partnerName, tone, !!next);
  const homeAction = resolvePartnerHomeAction(next, safeFollowupHref, isCet6);
  const latestRecord = partnerLatestRealMilestone(milestones, totalSubmittedAnswers);

  const tabIcons = {
    home: BookOpen,
    portrait: Sparkles,
    memory: Shell,
    log: NotebookPen,
  } as const;

  return (
    <div
      className={styles.hub}
      data-testid="partner-hub"
      data-active-tab={activeTab}
      data-partner-name={partnerName}
      data-tone={tone}
      data-goal-id={goalId}
    >
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>我的伙伴</h1>
          <p className={styles.pageSubtitle}>{partnerName}陪你按真实交卷记录，接着学下一步</p>
        </div>
        <button
          ref={settingsTriggerRef}
          type="button"
          className={styles.settingsButton}
          onClick={(event) => openModal("settings", event.currentTarget)}
        >
          <Settings2 size={19} aria-hidden="true" />
          伙伴设置
        </button>
      </div>

      <div
        className={styles.tabList}
        role="tablist"
        aria-label="我的伙伴页面标签"
        data-testid="partner-tabs"
      >
        {PARTNER_TABS.map((tab, index) => {
          const Icon = tabIcons[tab.id];
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={`partner-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`partner-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              className={`${styles.tabButton} ${isSelected ? styles.tabSelected : ""}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <p className={styles.notice} role="status" data-testid="partner-notice">
          <Check size={18} aria-hidden="true" />
          {notice}
        </p>
      )}

      <div
        key={activeTab}
        className={styles.tabPanel}
        id={`partner-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`partner-tab-${activeTab}`}
        tabIndex={0}
        data-testid="partner-panel"
      >
        {activeTab === "home" && (
          <>
            <section className={styles.hero} aria-label="伙伴主页">
              {/* A4：C4 专属三维学习港湾，回调分别打开既有助手、伙伴设置与记忆海湾。 */}
              <div
                className={styles.sceneSlot}
                data-slot="partner-harbor"
                data-partner-name={partnerName}
                data-testid="partner-harbor-slot"
              >
                <PartnerHarbor
                  partnerName={partnerName}
                  onTalk={handleTalk}
                  onSettings={() => openModal("settings", settingsTriggerRef.current)}
                  onMemory={() => setActiveTab("memory")}
                />
              </div>

              <div className={styles.suggestion}>
                <p className={styles.pretag}>
                  <Waves size={18} aria-hidden="true" />
                  {partnerName}的建议
                </p>
                <h2 className={styles.greeting} data-testid="partner-suggestion-title">
                  {next
                    ? homeAction.kind === "retry" ? "再练一道同类题" : "回顾上次的错题"
                    : homeAction.kind === "assessment"
                      ? "先一起摸个底吧"
                      : "先看看你的学习画像"}
                </h2>
                <p className={styles.introText} data-testid="partner-greeting">
                  {greeting}
                </p>
                <div className={styles.topic} data-testid="partner-followup-note">
                  <span className={styles.cardIcon} aria-hidden="true">
                    {next ? <Headphones size={19} /> : <NotebookPen size={19} />}
                  </span>
                  <div className={styles.topicBody}>
                    {next && <span className={styles.srOnly}>上次留下的问题：</span>}
                    <strong>{next ? next.title : "当前没有待跟进的错题"}</strong>
                    <small>
                      {next
                        ? next.reason
                        : "去看看最近的学习进度吧。"}
                    </small>
                  </div>
                </div>
                <div className={styles.introActions}>
                  {homeAction.kind === "retry" && (
                    <Link href={homeAction.href} className={styles.primaryButton}>
                      {homeAction.label}
                      <ArrowRight size={18} aria-hidden="true" />
                    </Link>
                  )}
                  {homeAction.kind === "basis" && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={(event) => openModal("basis", event.currentTarget)}
                    >
                      <Info size={18} aria-hidden="true" />
                      {homeAction.label}
                    </button>
                  )}
                  {homeAction.kind === "assessment" && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={startAssessment}
                    >
                      {homeAction.label}
                      <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  )}
                  {homeAction.kind === "portrait" && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={() => setActiveTab("portrait")}
                    >
                      {homeAction.label}
                      <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  )}
                  {homeAction.kind === "retry" && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={(event) => openModal("basis", event.currentTarget)}
                    >
                      <Info size={18} aria-hidden="true" />
                      查看详情
                    </button>
                  )}
                  {(homeAction.kind === "assessment" || homeAction.kind === "portrait") && (
                    <Link href={followupLink} className={styles.secondaryButton}>
                      查看练习记录
                    </Link>
                  )}
                </div>
              </div>
            </section>

            {latestRecord && (
              <>
                <div className={styles.recordHead}>
                  <h3>最近一次练习</h3>
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={() => setActiveTab("log")}
                  >
                    成长日志
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className={styles.record} data-testid="partner-latest-record">
                  <span className={styles.recordIcon} aria-hidden="true">
                    <History size={19} />
                  </span>
                  <div className={styles.recordBody}>
                    <strong>{latestRecord.title}</strong>
                    <p>{partnerChineseDate(latestRecord.at, nowMs)}交卷 · 已交卷练习批次</p>
                  </div>
                  <span className={styles.recordBadge}>
                    <Check size={18} aria-hidden="true" />
                    已交卷
                  </span>
                </div>
              </>
            )}
          </>
        )}

        {activeTab === "portrait" && (
          <div className={styles.portraitGrid}>
            <section className={styles.card} aria-label="学习画像详情">
              <div className={styles.cardHeader}>
                <span className={styles.cardIcon}>
                  <BookOpen size={19} aria-hidden="true" />
                </span>
                <h2>学习画像</h2>
                <span className={styles.pillSmall}>{goalTitle}</span>
              </div>
              <p className={styles.cardLead}>
                点击主题，查看答题详情。
              </p>
              {topicProgress.length > 0 ? (
                <ul className={styles.metricList}>
                  {topicProgress.slice(0, 6).map((item) => {
                    const percent = partnerPercent(item.correct, item.count) ?? 0;
                    return (
                      <li key={item.topic}>
                        <button
                          type="button"
                          className={styles.metricButton}
                          onClick={() => handleTopicDetail(item)}
                        >
                          <span className={styles.metricLine}>
                            <span className={styles.metricTopic}>{item.topic}</span>
                            <span className={styles.metricValue}>
                              {item.correct} / {item.count} · {percent}%
                              <ChevronRight size={18} aria-hidden="true" />
                            </span>
                          </span>
                          <span className={styles.track} aria-hidden="true">
                            <span className={styles.trackFill} style={{ width: `${percent}%` }} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className={styles.emptyInline} data-testid="portrait-no-records">
                  还没有已交卷的练习题。完成一次练习后，这里会按主题显示答对题数。
                </div>
              )}
              <hr className={styles.divider} />
              <small className={styles.sourceNote}>
                来自 {totalSubmittedAnswers} 道已提交练习题。
              </small>

              <h3 className={styles.subHeading}>摸底结果</h3>
              {assessmentSummary && assessmentSummary.goalId === goalId ? (
                <div className={styles.assessmentSummary} data-testid="assessment-summary">
                  <p className={styles.assessmentCaption}>
                    {assessmentSummary.result.sampleLabel} · 本次结果
                  </p>
                  <ul className={styles.dimensionList}>
                    {ASSESSMENT_DIMENSIONS.map((definition) => {
                      const score = assessmentSummary.result.dimensions[definition.id];
                      if (!score) return null;
                      const percent =
                        score.status === "observed"
                          ? partnerPercent(score.correct ?? 0, score.total)
                          : null;
                      return (
                        <li key={definition.id} className={styles.dimensionRow}>
                          <span className={styles.dimensionLabel}>{definition.label}</span>
                          <span className={styles.dimensionValue}>{score.display}</span>
                          {percent !== null && (
                            <span className={styles.track} aria-hidden="true">
                              <span className={styles.trackFill} style={{ width: `${percent}%` }} />
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <p className={styles.observationText}>
                    {assessmentSummary.result.observation.suggestion}
                  </p>
                  <div className={styles.selfDescription}>
                    <strong>自我描述</strong>
                    {assessmentSummary.result.selfDescription.selections.length > 0 && (
                      <ul>
                        {assessmentSummary.result.selfDescription.selections.map((selection) => (
                          <li key={selection.promptId}>
                            {selection.question}：{selection.selectedLabels.join("、") || "未选择"}
                          </li>
                        ))}
                      </ul>
                    )}
                    {assessmentSummary.result.selfDescription.freeText && (
                      <p>自由自述：{assessmentSummary.result.selfDescription.freeText}</p>
                    )}
                    {assessmentSummary.result.selfDescription.selections.length === 0 &&
                      !assessmentSummary.result.selfDescription.freeText && (
                        <p>本次未填写自我描述。</p>
                      )}
                  </div>
                </div>
              ) : !isCet6 ? (
                generalSummary && generalSummary.goalId === goalId ? (
                  <GeneralAssessmentSummary result={generalSummary.result} />
                ) : (
                  <p className={styles.emptyInline}>
                    还没有本次快速摸底结果。完成 3 道小样本短题后，这里会显示本次作答与下一步建议。
                  </p>
                )
              ) : (
                <p className={styles.emptyInline}>
                  完成快速摸底后，在这里查看学习建议。
                </p>
              )}
            </section>

            <div className={styles.portraitSide}>
              <section className={`${styles.card} ${styles.aquaCard}`}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardIcon}>
                    <Sparkles size={19} aria-hidden="true" />
                  </span>
                  <h3>{partnerName}的观察</h3>
                </div>
                <h2 className={styles.observationTitle}>
                  {next ? next.title : "暂时没有待跟进的错题"}
                </h2>
                <p className={styles.cardLead}>
                  {next
                    ? next.reason
                    : "可以回看已交卷的练习记录，也可以做一次快速摸底，了解当前目标下的小样本作答情况。"}
                </p>
                {next ? (
                  <button
                    type="button"
                    className={styles.softButton}
                    onClick={(event) => openModal("basis", event.currentTarget)}
                  >
                    查看详情
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                ) : (
                  <Link href={followupLink} className={styles.softButton}>
                    查看练习记录
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                )}
              </section>

              <section className={styles.card}>
                <h3 className={styles.subHeadingTight}>快速摸底</h3>
                {isCet6 ? (
                  <>
                    <p className={styles.cardLead}>{ASSESSMENT_DISCLAIMER}</p>
                    {assessmentOpen ? (
                      <div className={styles.assessmentWrap}>
                        <QuickAssessment
                          key={goalId}
                          goalId={goalId}
                          onComplete={handleAssessmentComplete}
                          onSkip={() => {
                            setAssessmentOpen(false);
                            setNotice("已跳过快速摸底，可随时重新开始。");
                          }}
                        />
                        <button
                          type="button"
                          className={styles.softButton}
                          onClick={() => setAssessmentOpen(false)}
                        >
                          收起摸底题卡
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.softButton}
                        onClick={() => setAssessmentOpen(true)}
                        data-testid="assessment-start"
                      >
                        {assessmentSummary ? "重新摸底" : "开始摸底"}
                        <ArrowRight size={18} aria-hidden="true" />
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <p className={styles.cardLead}>{GENERAL_ASSESSMENT_DISCLAIMER}</p>
                    {assessmentOpen ? (
                      <div className={styles.assessmentWrap}>
                        <GeneralQuickAssessment
                          key={goalId}
                          goalId={goalId}
                          goalTitle={goalTitle}
                          onComplete={handleGeneralAssessmentComplete}
                          onSkip={() => {
                            setAssessmentOpen(false);
                            setNotice("已收起快速摸底，可随时重新开始。");
                          }}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.softButton}
                        onClick={() => setAssessmentOpen(true)}
                        data-testid="general-assessment-start"
                      >
                        {generalSummary && generalSummary.goalId === goalId ? "重新摸底" : "开始摸底"}
                        <ArrowRight size={18} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === "memory" && (
          <div className={styles.memoryTab}>
            {/* A5：P1 动态记忆海湾，账户 key + 当前目标 UUID 双重隔离，直连真实 M1 存储。 */}
            <div
              data-slot="memory-bay"
              data-goal-id={goalId}
              data-partner-name={partnerName}
              data-testid="memory-bay-slot"
            >
              <MemoryBay key={accountKey ?? goalId} goalId={goalId} partnerName={partnerName} />
            </div>
          </div>
        )}

        {activeTab === "log" && (
          <section className={styles.card} aria-label="成长日志">
            <h2>成长日志</h2>
            <p className={styles.cardLead}>你和{partnerName}的共同学习记录</p>
            {milestones.length > 0 ? (
              <ol className={styles.logList} data-testid="milestone-list">
                {milestones.map((milestone) => (
                  <li key={milestone.id} className={styles.logItem}>
                    <span className={styles.logIcon} aria-hidden="true">
                      <NotebookPen size={18} />
                    </span>
                    <div className={styles.logBody}>
                      <div className={styles.logMeta}>
                        <time dateTime={partnerChineseDate(milestone.at, nowMs)}>
                          {partnerChineseDate(milestone.at, nowMs)}
                        </time>
                        {partnerIsSyntheticTitle(milestone.title) && (
                          <span className={styles.sampleBadge}>示例数据</span>
                        )}
                      </div>
                      <strong>{milestone.title}</strong>
                      <small>来源：已交卷练习批次</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className={styles.emptyInline} data-testid="milestone-empty">
                还没有学习足迹。完成一次已交卷练习后，这里会按日期记录真实的学习里程碑。
              </div>
            )}
          </section>
        )}
      </div>

      <dialog
        ref={modalRef}
        className={styles.dialog}
        aria-label={
          openModalKind === "settings"
            ? "伙伴设置"
            : openModalKind === "basis"
              ? "跟进依据"
              : "练习主题依据"
        }
        onClose={handleModalClose}
        onClick={handleBackdropClick}
        data-testid="partner-dialog"
      >
        {openModalKind === "settings" && (
          <>
            <div className={styles.dialogHead}>
              <h3>伙伴设置</h3>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="关闭伙伴设置"
                onClick={closeModal}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <label className={styles.field} htmlFor="partner-name-input">
              给小鲸鱼起个名字（1–8 个字符）
              <input
                id="partner-name-input"
                type="text"
                value={draftName}
                maxLength={16}
                autoComplete="off"
                onChange={(event) => {
                  setDraftName(event.target.value);
                  if (nameError) setNameError(null);
                }}
              />
            </label>
            {nameError && (
              <p className={styles.fieldError} role="alert">
                {nameError}
              </p>
            )}
            <label className={styles.field} htmlFor="partner-tone-select">
              陪伴语气
              <select
                id="partner-tone-select"
                value={draftTone}
                onChange={(event) => setDraftTone(event.target.value as PartnerTone)}
              >
                {PARTNER_TONES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <p className={styles.dialogNote}>
              仅在当前会话预览名字与语气，不会更改已有 AI 助手，也不属于记忆管理。
            </p>
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={handleSaveSettings}
                data-testid="settings-save"
              >
                保存本次预览
              </button>
              <button type="button" className={styles.secondaryButton} onClick={closeModal}>
                取消
              </button>
            </div>
          </>
        )}

        {openModalKind === "basis" && next && (
          <>
            <div className={styles.dialogHead}>
              <h3>判断依据 · {goalTitle}</h3>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="关闭判断依据"
                onClick={closeModal}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <p className={styles.dialogBody}>{next.title}</p>
            <div className={styles.dialogNote}>{next.reason}</div>
            <p className={styles.sourceNote}>
              来自这个目标的练习记录。
            </p>
            <div className={styles.dialogActions}>
              {safeFollowupHref && (
                <Link href={next.href!} className={styles.primaryButton} onClick={closeModal}>
                  换一道题
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              )}
              <Link href={followupLink} className={styles.secondaryButton} onClick={closeModal}>
                查看练习记录
              </Link>
              <button type="button" className={styles.secondaryButton} onClick={closeModal}>
                知道了
              </button>
            </div>
          </>
        )}

        {openModalKind === "topic" && topicDetail && (
          <>
            <div className={styles.dialogHead}>
              <h3>练习依据 · {topicDetail.topic}</h3>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="关闭练习依据"
                onClick={closeModal}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <p className={styles.dialogBody}>
              最近最多 20 道已提交练习中，答对 {topicDetail.correct} / {topicDetail.count} 题（
              {partnerPercent(topicDetail.correct, topicDetail.count) ?? 0}%）。
            </p>
            <p className={styles.sourceNote}>
              来自这个目标下的练习记录。
            </p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.primaryButton} onClick={closeModal}>
                知道了
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
