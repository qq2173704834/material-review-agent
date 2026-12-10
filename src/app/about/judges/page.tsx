import { SampleButton } from "@/components/sample-button";
import { MistakeSearchStatus } from "@/components/mistake-search-status";
import { getRuntimeStatus } from "@/lib/server/runtime-status";
import { publicContentStats } from "@/lib/server/public-content-stats";
import Link from "next/link";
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

  return (
    <main className="min-h-screen bg-[#F7F5FF] px-4 py-6 text-[#1F1B3A] sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E7E2FA] bg-white px-5 py-4">
          <Link href="/" className="font-bold">
            考试与学习
          </Link>
          <span className="text-sm text-[#5E5878]">国赛评审导览</span>
          <Link href="/login" className="ml-auto px-3 py-2 text-sm font-medium text-[#4B32A8]">
            登录
          </Link>
        </header>

        <section className="rounded-3xl bg-[#1F1B3A] p-6 text-white sm:p-8">
          <p className="text-sm text-[#D9D0F7]">3 分钟产品体验</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">从考试目标到材料自检的备考闭环</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-[#D9D0F7]">
            导览页公开可看。登录后可使用示例账号体验，示例数据与个人账号分开保存。
          </p>
          <div className="mt-5">
            <SampleButton redirectTo="/" label="直接体验（无需注册）" variant="primary" />
            <p className="mt-2 text-xs text-[#D9D0F7]">示例数据独立保存，24 小时后失效</p>
          </div>
        </section>

        <section
          className="rounded-2xl border border-[#E7E2FA] bg-white p-5 sm:p-6"
          aria-labelledby="public-content-heading"
          data-public-content-stats={JSON.stringify(stats)}
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#6D4FD8]">实时内容统计</p>
              <h2 id="public-content-heading" className="mt-1 text-lg font-bold">
                已收录的公开与原创内容
              </h2>
            </div>
            <p className="text-xs text-[#5E5878]">统计时间：{stats.countedAt}</p>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["已发布考试公告", stats.exams],
              ["有通知的学校", stats.schools],
              ["校园通知", stats.campusNotices],
              ["学习条目", stats.learning],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-[#F7F5FF] p-3">
                <dt className="text-xs text-[#5E5878]">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-[#33275D]">{value}</dd>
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

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(290px,0.8fr)]">
          <section className="space-y-4">
            {scoring.map((section) => (
              <div
                key={section.group}
                className="rounded-2xl border border-[#E7E2FA] bg-white p-5 sm:p-6"
              >
                <div className="mb-4 flex items-baseline justify-between gap-3">
                  <h2 className="text-lg font-bold">{section.group}</h2>
                  <span className="text-sm text-[#5E5878]">{section.weight}</span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {section.items.map((item) => (
                    <article
                      key={item.name}
                      className="rounded-xl border border-[#E7E2FA] bg-[#FCFBFF] p-4"
                    >
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold">{item.name}</h3>
                        <span className="ml-auto rounded-full bg-[#EEE9FF] px-2.5 py-1 text-xs font-medium text-[#4B32A8]">
                          {item.weight}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-[#3B3558]">{item.description}</p>
                      <Link
                        className="mt-3 inline-flex min-h-10 items-center font-medium text-[#6D4FD8] underline-offset-4 hover:underline"
                        href={item.href}
                      >
                        去体验：{item.name} →
                      </Link>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <aside className="space-y-6">
            <section className="rounded-2xl border border-[#E7E2FA] bg-white p-5">
              <h2 className="text-lg font-bold">体验路线</h2>
              <ol className="mt-3 divide-y divide-[#F1EEFB]">
                {route.map((step) => (
                  <li key={step.time} className="flex gap-3 py-3">
                    <span className="w-11 shrink-0 pt-0.5 text-sm font-bold tabular-nums text-[#6D4FD8]">
                      {step.time}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold">{step.title}</h3>
                      <p className="mt-1 text-xs leading-5 text-[#5E5878]">{step.detail}</p>
                    </div>
                    <Link
                      href={step.href}
                      aria-label={`开始：${step.title}`}
                      className="flex min-h-10 shrink-0 items-center rounded-lg bg-[#F7F5FF] px-3 text-sm font-medium text-[#4B32A8]"
                    >
                      开始
                    </Link>
                  </li>
                ))}
              </ol>
            </section>

            <section
              className="rounded-2xl border border-[#E7E2FA] bg-white p-5"
              aria-label="当前运行状态"
            >
              <h2 className="text-lg font-bold">当前运行状态</h2>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5E5878]">模型</dt>
                  <dd className="text-right">{model}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5E5878]">检索</dt>
                  <dd className="text-right">{status.retrieval}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5E5878]">视觉模型</dt>
                  <dd>{status.vision === "configured" ? "已配置" : "未配置"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5E5878]">语音</dt>
                  <dd>使用浏览器朗读</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5E5878]">最近评测</dt>
                  <dd className="text-right">{evaluatedAt}</dd>
                </div>
                {status.budget.limit > 0 && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#5E5878]">今日模型额度</dt>
                    <dd className="text-right">
                      {status.budget.exhausted
                        ? "今日真实模型额度已用完，当前为演示结果"
                        : `${status.budget.usedTokens.toLocaleString()} / ${status.budget.limit.toLocaleString()} Token`}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
            <section className="rounded-2xl border border-[#E7E2FA] bg-white p-5">
              <h2 className="text-base font-bold">端云检索</h2>
              <p className="mt-2 text-sm leading-6 text-[#3B3558]">
                公共资料在服务端检索，个人错题只在当前浏览器检索。
              </p>
              <MistakeSearchStatus />
            </section>
            <Link
              href="/national-evaluation"
              className="block rounded-xl border border-[#E7E2FA] bg-white p-4 text-sm font-medium text-[#4B32A8]"
            >
              查看评测报告 →
            </Link>
          </aside>
        </div>
      </div>
    </main>
  );
}
