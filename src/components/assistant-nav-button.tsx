"use client";

import { MessageCircle } from "lucide-react";
import type { ReactElement } from "react";

export function AssistantNavButton(): ReactElement {
  return (
    <button
      type="button"
      className="mobile-assistant-nav flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-primary"
      aria-label="打开 AI 助手"
      onClick={() => window.dispatchEvent(new Event("exam-assistant:open"))}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-primary text-white shadow-sm">
        <MessageCircle size={18} aria-hidden="true" />
      </span>
      <span className="text-[11px] font-semibold">AI 助手</span>
    </button>
  );
}
