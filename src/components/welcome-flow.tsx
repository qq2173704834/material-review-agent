"use client";

import { EXAM_CATEGORIES, EXAM_REGIONS } from "@/domain/exam-catalog";
import { useRouter } from "next/navigation";
import { useState, type ReactElement } from "react";

const languageWeaknesses = ["词汇", "听力", "阅读", "写作与翻译"];
const generalWeaknesses = ["基础知识", "理解分析", "答题速度", "实战练习"];

export function WelcomeFlow(): ReactElement {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState("cet6");
  const [region, setRegion] = useState("全国");
  const [weeklyHours, setWeeklyHours] = useState(10);
  const [weaknesses, setWeaknesses] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selectedCategory = EXAM_CATEGORIES.find(([id]) => id === category);
  const options =
    category === "cet4" || category === "cet6" ? languageWeaknesses : generalWeaknesses;

  async function finish(): Promise<void> {
    if (busy || !selectedCategory) return;
    setBusy(true);
    setError("");
    const weakText = weaknesses.length ? weaknesses.join("、") : "暂未自评";
    const question = `请根据我的考试目标：${selectedCategory[1]}（${region}），我每周可投入${weeklyHours}小时，当前自评薄弱项：${weakText}。结合我的学习记录，为我提出一份近期备考计划草稿并说明依据，等待我确认后再写入。`;
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: {
            category,
            region,
            minutesPerDay: Math.round((weeklyHours * 60) / 7),
            foundation: weaknesses.length ? `自评薄弱项：${weakText}` : "",
          },
        }),
      });
      const payload = await response.json();
      if (!response.ok || typeof payload.goal?.id !== "string")
        throw new Error(payload.error || "考试目标暂时无法保存，请重试。");
      window.localStorage.setItem(
        "study-assistant-startup",
        JSON.stringify({ goalId: payload.goal.id, question }),
      );
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败，请重试。");
      setBusy(false);
    }
  }

  return (
    <main className="welcome-page mx-auto grid min-h-[calc(100dvh-2rem)] max-w-5xl items-center gap-8 px-5 py-8 lg:grid-cols-[0.8fr_1.2fr]">
      <section className="welcome-hero">
        <div aria-hidden="true" className="whale-hero">
          <svg viewBox="0 0 240 190" role="img" aria-label="小鲸鱼陪你制定备考计划">
            <ellipse cx="120" cy="164" rx="82" ry="13" fill="#e8e3ff" />
            <path
              d="M63 104c0-37 26-62 62-62 35 0 59 22 62 55 15-7 27 2 26 16-1 12-12 20-28 19-9 24-31 38-63 38-36 0-59-25-59-66Z"
              fill="#72d1dc"
              stroke="#18536d"
              strokeWidth="7"
            />
            <path
              d="m85 50 9-20 19 9 14-17 14 17 20-9 8 22"
              fill="#fff"
              stroke="#18536d"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <ellipse cx="105" cy="95" rx="7" ry="10" fill="#18536d" />
            <ellipse cx="148" cy="95" rx="7" ry="10" fill="#18536d" />
            <path
              d="M111 116q17 15 33 0"
              fill="none"
              stroke="#18536d"
              strokeWidth="6"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <p className="eyebrow">一分钟完成设置</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">从一个目标开始</h1>
        <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
          选好考试与每周时间，小鲸鱼会帮你整理第一份备考计划。
        </p>
      </section>

      <section className="welcome-form surface" aria-label="首次备考设置">
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="font-semibold">第 {step + 1} 步 / 3</p>
          <button
            type="button"
            className="text-sm text-muted-foreground underline"
            onClick={() => router.push("/")}
          >
            先跳过
          </button>
        </div>
        <div className="mb-6 grid grid-cols-3 gap-2" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <span
              key={item}
              className={`h-1.5 rounded-full ${item <= step ? "bg-primary" : "bg-muted"}`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">你准备参加什么考试？</h2>
            <label className="block text-sm font-medium">
              考试
              <select
                className="mt-2 block min-h-12 w-full rounded-lg border bg-background px-3"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {EXAM_CATEGORIES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              地区
              <select
                className="mt-2 block min-h-12 w-full rounded-lg border bg-background px-3"
                value={region}
                onChange={(event) => setRegion(event.target.value)}
              >
                {EXAM_REGIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-xl font-semibold">每周大约能学多久？</h2>
            <label className="block text-sm font-medium">
              每周可用时间：<output className="ml-1 tabular-nums">{weeklyHours} 小时</output>
              <input
                className="mt-5 block w-full accent-primary"
                type="range"
                min={2}
                max={30}
                step={1}
                value={weeklyHours}
                onChange={(event) => setWeeklyHours(Number(event.target.value))}
              />
              <span className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span>2 小时</span>
                <span>30 小时</span>
              </span>
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">你最想先补哪一部分？</h2>
            <p className="text-sm text-muted-foreground">可多选，也可以跳过。</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((option) => (
                <label
                  key={option}
                  className="flex min-h-12 items-center gap-3 rounded-lg border px-3"
                >
                  <input
                    type="checkbox"
                    checked={weaknesses.includes(option)}
                    onChange={(event) =>
                      setWeaknesses((current) =>
                        event.target.checked
                          ? [...current, option]
                          : current.filter((item) => item !== option),
                      )
                    }
                  />
                  {option}
                </label>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="mt-8 flex items-center justify-between gap-3">
          <button
            type="button"
            className="button-secondary min-h-11"
            disabled={step === 0 || busy}
            onClick={() => setStep((value) => Math.max(0, value - 1))}
          >
            上一步
          </button>
          {step < 2 ? (
            <button
              type="button"
              className="button-primary min-h-11"
              onClick={() => setStep((value) => Math.min(2, value + 1))}
            >
              下一步
            </button>
          ) : (
            <button
              type="button"
              className="button-primary min-h-11"
              disabled={busy}
              onClick={() => void finish()}
            >
              {busy ? "正在准备计划…" : "生成我的备考计划"}
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
