import type { ReactElement } from "react";
import { SampleButton } from "@/components/sample-button";
import { AccountForm } from "@/components/account-forms";
import { StudyHeroScene } from "@/components/study-hero-scene";
import Link from "next/link";
export const dynamic = "force-dynamic";
export default function Page(): ReactElement {
  return (
    <main className="auth-page mx-auto grid max-w-5xl grid-cols-1 gap-8 px-5 py-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-16">
      <div className="auth-hero-panel">
        <p className="text-sm font-semibold text-primary">考试与学习 · 大学生备考中心</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
          让每一步备考都有方向
        </h1>
        <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
          找到考试目标，规划学习节奏，再用练习和长难句拆解持续前进。
        </p>
        <StudyHeroScene />
      </div>
      <section className="auth-form-panel min-w-0 rounded-3xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <SampleButton variant="primary" />
          <p className="mt-2 text-xs text-muted-foreground">示例进度独立保存，24 小时后失效</p>
        </div>
        <AccountForm mode="login" />
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link className="underline underline-offset-4" href="/about/judges">
            国赛评审导览
          </Link>
        </p>
      </section>
    </main>
  );
}
