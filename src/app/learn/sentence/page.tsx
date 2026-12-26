import { SentenceExplainer } from "@/components/sentence-explainer";
import { AppShell } from "@/components/app-shell";
import { sessionAccount } from "@/lib/server/account-auth";
import { imageOcrAvailable } from "@/lib/server/image-ocr";
import { Languages } from "lucide-react";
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
        <Link href="/learn" className="inline-flex min-h-11 items-center text-sm text-[#5E5878]">
          ← 返回学习资源
        </Link>
        <header className="space-y-1">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[#EEE9FF] text-[#4B32A8]"
            >
              <Languages size={24} strokeWidth={1.8} />
            </span>
            <h1 className="text-[24px] font-bold leading-8 text-[#1F1B3A] sm:text-[28px] sm:leading-9">
              长难句拆解
            </h1>
          </div>
          <p className="text-[13px] leading-5 text-[#5E5878] sm:text-[15px] sm:leading-6">
            粘贴一个英文句子，按步骤看结构、听讲解、读译文。
          </p>
        </header>
        <SentenceExplainer accountId={account.id} imageOcrAvailable={imageOcrAvailable()} />
      </div>
    </AppShell>
  );
}
