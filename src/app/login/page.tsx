import { AssistantMascot } from "@/components/assistant-mascot";
import type { ReactElement } from "react";
import { SampleButton } from "@/components/sample-button";
import { AccountForm } from "@/components/account-forms";
import Link from "next/link";
export const dynamic = "force-dynamic";
export default function Page(): ReactElement {
  return (
    <main className="auth-page mx-auto max-w-lg px-5 py-12">
      <div className="whale-hero">
        <AssistantMascot />
      </div>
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
    </main>
  );
}
