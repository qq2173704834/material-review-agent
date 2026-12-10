import { SentenceExplainer } from "@/components/sentence-explainer";
import { AppShell } from "@/components/app-shell";
import { sessionAccount } from "@/lib/server/account-auth";
import { imageOcrAvailable } from "@/lib/server/image-ocr";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

export default async function SentencePage(): Promise<ReactElement | null> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) return null;
  return (
    <AppShell activePage="learn">
      <div className="mx-auto max-w-7xl space-y-5">
        <Link href="/learn" className="text-sm text-muted-foreground">
          ← 返回学习资源
        </Link>
        <header className="page-heading">
          <h1 className="my-2 text-3xl font-semibold">长难句拆解</h1>
          <p>粘贴一个英文句子，按步骤看结构、听讲解、读译文。</p>
        </header>
        <SentenceExplainer accountId={account.id} imageOcrAvailable={imageOcrAvailable()} />
      </div>
    </AppShell>
  );
}
