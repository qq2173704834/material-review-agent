import { SampleButton } from "@/components/sample-button";
import { MistakeSearchStatus } from "@/components/mistake-search-status";
import { getRuntimeStatus } from "@/lib/server/runtime-status";
import { publicContentStats } from "@/lib/server/public-content-stats";
import Link from "next/link";
import { ArrowRight, CircleCheck, Clock3, Minus, Sailboat } from "lucide-react";
import styles from "./judges.module.css";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

const scoring = [
  {
    group: "AI 技术深度",
    weight: "35%",
    items: [
      {
        name: "大模型集成",
        weight: "8%",
        description: "服务端兼容接口、结构化输出与结果校验。",
        href: "/learn",
      },
      {
        name: "Agent / 工作流",
        weight: "8%",
        description: "备考 Agent 读取目标、日程与学习进度，生成待确认的操作提案。",
        href: "/",
      },
      {
        name: "RAG 检索增强",
        weight: "6%",
        description: "从学习资料与公开内容检索依据，并随回答展示来源。",
        href: "/learn",
      },
      {
        name: "多模态",
        weight: "5%",
        description: "语音输入、听力朗读、扫描文字识别与长难句动画。",
        href: "/learn/sentence",
      },
      {
        name: "AI 安全与可控",
        weight: "4%",
        description: "引用校验、输入隔离，以及需要学生确认的写入操作。",
        href: "/tasks/new",
      },
      {
        name: "工具调用",
        weight: "4%",
        description: "Function Calling（站内 Agent）+ 本地 stdio MCP（4项只读工具）。",
        href: "/",
      },
    ],
  },
  {
    group: "其他评分维度",
    weight: "65%",
    items: [
      {
        name: "创新性",
        weight: "25%",
        description: "备考航线、对话可操作卡片与长难句拆解。",
        href: "/me/voyage",
      },
      {
        name: "前端工程质量",
        weight: "10%",
        description: "响应式交互与性能测量记录。",
        href: "/learn",
      },
      {
        name: "实用性",
        weight: "10%",
        description: "考试发现、个人安排、学习与材料自检形成连续流程。",
        href: "/exams",
      },
      {
        name: "用户体验",
        weight: "10%",
        description: "首页进度、学习建议、移动端导航和可操作练习。",
        href: "/practice",
      },
    ],
  },
];

const route = [
  { time: "0:00", title: "从考试目标开始", detail: "查看考试目标和一周备考安排。", href: "/me" },
  {
    time: "0:40",
    title: "向 Agent 提出计划需求",
    detail: "查看工具调用过程与待确认计划。",
    href: "/",
  },
  {
    time: "1:20",
    title: "完成一组练习",
    detail: "作答后查看判分依据、错题与复习日期。",
    href: "/practice?count=5",
  },
  { time: "2:00", title: "查看学习路线", detail: "查看薄弱项和备考航线。", href: "/me/voyage" },
  {
    time: "2:35",
    title: "检查报名材料",
    detail: "查看材料要求、检查结论和证据。",
    href: "/tasks/new",
  },
];

async function latestEvaluation(): Promise<string> {
  try {
    const report = await readFile(
      join(process.cwd(), "docs/national/review/B9/质量评测报告.md"),
      "utf8",
    );
    return report.match(/评测时间：([^\n]+)/u)?.[1]?.trim() || "报告未记录时间";
  } catch {
    return "评测待补充";
  }
}

export default async function JudgesPage(): Promise<ReactElement> {
  const status = getRuntimeStatus(true);
  const stats = publicContentStats();
  const evaluatedAt = await latestEvaluation();
  const model =
    status.mode === "live" && status.hasModelConfiguration
      ? `真实模型 · ${status.modelName}`
      : status.mode === "invalid"
        ? "配置异常"
        : "演示模式";

  const statusRows: Array<{ label: string; value: string; icon: typeof CircleCheck }> = [
    {
      label: "模型",
      value: model,
      icon: model === "配置异常" ? Clock3 : CircleCheck,
    },
    { label: "检索", value: status.retrieval, icon: CircleCheck },
    {
      label: "视觉模型",
      value: status.vision === "configured" ? "已配置" : "未配置",
      icon: status.vision === "configured" ? CircleCheck : Minus,
    },
    { label: "语音", value: "使用浏览器朗读", icon: Minus },
    {
      label: "最近评测",
      value: evaluatedAt,
      icon: evaluatedAt === "评测待补充" ? Clock3 : CircleCheck,
    },
  ];
  if (status.budget.limit > 0) {
    statusRows.push({
      label: "今日模型额度",
      value: status.budget.exhausted
        ? "今日真实模型额度已用完，当前为演示结果"
        : `${status.budget.usedTokens.toLocaleString()} / ${status.budget.limit.toLocaleString()} Token`,
      icon: status.budget.exhausted ? Clock3 : CircleCheck,
    });
  }

  return (
    <main className="min-h-screen bg-[#F7F5FF] px-4 py-6 text-[#1F1B3A] sm:px-7 lg:px-10">
      <div className={`${styles.guide} mx-auto space-y-6`}>
        <header className={styles.header}>
          <Link href="/" className={styles.brand}>
            考试与学习
          </Link>
          <span className={styles.headerNote}>国赛评审导览</span>
          <Link href="/login" className={styles.loginLink}>
            登录
          </Link>
        </header>

        <section className={styles.hero}>
          <span className={styles.watermark} aria-hidden="true">
            <Sailboat />
          </span>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>3 分钟产品体验</p>
            <h1 className={styles.heading}>从考试目标到材料自检的备考闭环</h1>
            <p className={styles.heroDescription}>
              导览页公开可看。登录后可使用示例账号体验，示例数据与个人账号分开保存。
            </p>
            <div className={styles.heroActions}>
              <SampleButton redirectTo="/" label="直接体验（无需注册）" variant="primary" />
              <p className="mt-2 text-xs text-[#5E5878]">示例数据独立保存，24 小时后失效</p>
            </div>
          </div>
        </section>

        <div className={styles.columns}>
          <section
            className={`${styles.route} ${styles.panel}`}
            aria-labelledby="guide-route-heading"
          >
            <h2 id="guide-route-heading" className={styles.sectionHeading}>
              体验路线
            </h2>
            <ol className={styles.routeList}>
              {route.map((step, index) => (
                <li key={step.time} className={styles.routeStep}>
                  <Sailboat className={styles.stepIcon} aria-hidden="true" />
                  <div className={styles.stepBody}>
                    <div className={styles.stepTitleRow}>
                      <h3 className={styles.stepTitle}>{step.title}</h3>
                      <span className={styles.stepTime}>{step.time}</span>
                    </div>
                    <p className={styles.stepDetail}>{step.detail}</p>
                    {index === 0 ? (
                      <Link
                        href={step.href}
                        aria-label={`开始：${step.title}`}
                        className={styles.primaryRouteLink}
                      >
                        开始
                      </Link>
                    ) : (
                      <Link
                        href={step.href}
                        aria-label={`开始：${step.title}`}
                        className={styles.routeArrowLink}
                      >
                        继续体验 <ArrowRight aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section
            className={`${styles.stats} ${styles.panel}`}
            aria-labelledby="public-content-heading"
            data-public-content-stats={JSON.stringify(stats)}
          >
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#6D4FD8]">实时内容统计</p>
                <h2 id="public-content-heading" className={styles.sectionHeading}>
                  已收录的公开与原创内容
                </h2>
              </div>
              <p className="text-xs text-[#5E5878]">统计时间：{stats.countedAt}</p>
            </div>
            <dl className={styles.statGrid}>
              {[
                ["已发布考试公告", stats.exams],
                ["有通知的学校", stats.schools],
                ["校园通知", stats.campusNotices],
                ["学习条目", stats.learning],
              ].map(([label, value]) => (
                <div key={label} className={styles.statCell}>
                  <dt className="text-xs text-[#5E5878]">{label}</dt>
                  <dd className={styles.statValue}>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 grid gap-4 border-t border-[#F1EEFB] pt-4 text-sm sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">公开来源数据</h3>
                <p className="mt-1 leading-6 text-[#5E5878]">
                  学习条目中，官方来源 {stats.officialLearning} 条，非官方参考{" "}
                  {stats.secondaryLearning}{" "}
                  条；与原创属性可能重叠。校园学校数按当前有未撤回通知的学校统计。
                </p>
              </div>
              <div>
                <h3 className="font-semibold">原创内容与评测样本</h3>
                <p className="mt-1 leading-6 text-[#5E5878]">
                  原创学习条目 {stats.originalLearning} 条；另有合成评测样本：材料{" "}
                  {stats.evaluation.materials} 份、 练习 {stats.evaluation.practice} 道、检索问题{" "}
                  {stats.evaluation.retrievalQuestions} 条。
                  {stats.unclassifiedLearning > 0 &&
                    ` 未分类学习条目 ${stats.unclassifiedLearning} 条。`}
                </p>
              </div>
            </div>
          </section>

          <div className={styles.scoring}>
            {scoring.map((section) => (
              <section key={section.group} className={styles.groupPanel}>
                <div className={styles.groupHead}>
                  <h2 className={styles.sectionHeading}>{section.group}</h2>
                  <span className="text-sm text-[#5E5878]">{section.weight}</span>
                </div>
                <div className={styles.itemList}>
                  {section.items.map((item) => (
                    <article key={item.name} className={styles.item}>
                      <div className={styles.itemHead}>
                        <h3 className="font-semibold">{item.name}</h3>
                        <span className={styles.itemWeight}>{item.weight}</span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-[#3B3558]">{item.description}</p>
                      <Link
                        className="mt-3 inline-flex min-h-11 items-center font-medium text-[#6D4FD8] underline-offset-4 hover:underline"
                        href={item.href}
                      >
                        去体验：{item.name} →
                      </Link>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <section className={styles.statusPanel} aria-label="当前运行状态">
            <h2>当前运行状态</h2>
            <dl>
              {statusRows.map(({ label, value, icon: StatusIcon }) => (
                <div key={label} className={styles.statusRow}>
                  <dt className={styles.statusLabel}>{label}</dt>
                  <dd className={styles.statusValue}>
                    <StatusIcon aria-hidden="true" />
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section className={`${styles.retrieval} ${styles.panel}`}>
            <h2 className={styles.sectionHeading}>端云检索</h2>
            <p className="mt-2 text-sm leading-6 text-[#3B3558]">
              公共资料在服务端检索，个人错题只在当前浏览器检索。
            </p>
            <MistakeSearchStatus />
          </section>
          <Link href="/national-evaluation" className={styles.reportLink}>
            查看评测报告 →
          </Link>
        </div>
      </div>
    </main>
  );
}
