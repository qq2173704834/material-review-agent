"use client";

import { useEffect, useRef } from "react";
import { AssistantMascot } from "@/components/assistant-mascot";
import type { ReactElement } from "react";

export function AssistantNavButton(): ReactElement {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const restoreFocus = (): void => button.current?.focus();
    window.addEventListener("exam-assistant:focus-return", restoreFocus);
    return () => window.removeEventListener("exam-assistant:focus-return", restoreFocus);
  }, []);
  return (
    <button
      ref={button}
      type="button"
      className="mobile-assistant-nav flex flex-col items-center justify-center gap-0.5 rounded-xl"
      aria-label="打开 AI 助手"
      title="打开 AI 助手"
      onClick={() => window.dispatchEvent(new Event("exam-assistant:open"))}
    >
      <span className="mobile-assistant-orb" aria-hidden="true">
        <AssistantMascot size={32} />
      </span>
      <span className="text-[11px] font-semibold">AI 助手</span>
    </button>
  );
}
