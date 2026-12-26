"use client";

import { EXAM_CATEGORIES, EXAM_REGIONS } from "@/domain/exam-catalog";
import { Clock3, ListChecks, Target } from "lucide-react";
import styles from "./welcome-flow.module.css";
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
    <main
      className={`${styles.welcome} welcome-page mx-auto grid items-center gap-8 px-5 py-8 lg:grid-cols-[42fr_58fr]`}
    >
      <section className={styles.hero}>
        <div aria-hidden="true" className={styles.heroArt}>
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
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>一分钟完成设置</p>
          <h1 className={styles.heroTitle}>从一个目标开始</h1>
          <p className={styles.heroDescription}>
            选好考试与每周时间，小鲸鱼会帮你整理第一份备考计划。
          </p>
        </div>
      </section>

      <section className={styles.formCard} aria-label="首次备考设置">
        <div className={styles.stepRow}>
          <p className={styles.stepCount}>第 {step + 1} 步 / 3</p>
          <button type="button" className={styles.skipButton} onClick={() => router.push("/")}>
            先跳过
          </button>
        </div>
        <div className={styles.track} aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <span key={item} className={item <= step ? styles.active : undefined} />
          ))}
        </div>

        {step === 0 && (
          <div>
            <h2 className={styles.stepHeading}>
              <Target aria-hidden="true" />
              你准备参加什么考试？
            </h2>
            <label className={styles.field}>
              考试
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {EXAM_CATEGORIES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              地区
              <select value={region} onChange={(event) => setRegion(event.target.value)}>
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
          <div>
            <h2 className={styles.stepHeading}>
              <Clock3 aria-hidden="true" />
              每周大约能学多久？
            </h2>
            <label className={styles.field}>
              每周可用时间：
              <output className={styles.hoursValue}>
                <span className={styles.hoursNumber}>{weeklyHours}</span>
                <span className={styles.hoursUnit}>小时</span>
              </output>
              <input
                className={styles.range}
                type="range"
                min={2}
                max={30}
                step={1}
                value={weeklyHours}
                onChange={(event) => setWeeklyHours(Number(event.target.value))}
              />
              <span className={styles.rangeEnds}>
                <span>2 小时</span>
                <span>30 小时</span>
              </span>
            </label>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className={styles.stepHeading}>
              <ListChecks aria-hidden="true" />
              你最想先补哪一部分？
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">可多选，也可以跳过。</p>
            <div className={`${styles.weaknessGrid} grid sm:grid-cols-2`}>
              {options.map((option) => (
                <label
                  key={option}
                  className={`${styles.weaknessOption} ${weaknesses.includes(option) ? styles.selected : ""}`}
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

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.prevButton}
            disabled={step === 0 || busy}
            onClick={() => setStep((value) => Math.max(0, value - 1))}
          >
            上一步
          </button>
          {step < 2 ? (
            <button
              type="button"
              className={styles.nextButton}
              onClick={() => setStep((value) => Math.min(2, value + 1))}
            >
              下一步
            </button>
          ) : (
            <button
              type="button"
              className={styles.nextButton}
              disabled={busy}
              onClick={() => void finish()}
            >
              {busy ? "正在准备计划…" : "生成我的备考计划"}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
