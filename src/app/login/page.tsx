import { AssistantMascot } from "@/components/assistant-mascot";
import type { ReactElement } from "react";
import { SampleButton } from "@/components/sample-button";
import { AccountForm } from "@/components/account-forms";
export const dynamic = "force-dynamic";
export default function Page(): ReactElement {
  return (
    <main className="auth-page mx-auto max-w-lg px-5 py-12">
      <div className="whale-hero">
        <AssistantMascot />
      </div>
      <AccountForm mode="login" />
      {process.env.AI_MODE !== "live" && <SampleButton />}
    </main>
  );
}
