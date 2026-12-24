"use client";
import type { ReactElement } from "react";
export function OpenStudyAssistant({ goalId }: { goalId: string }): ReactElement {
  return (
    <button
      type="button"
      className="button-secondary min-h-11"
      onClick={() =>
        window.dispatchEvent(new CustomEvent("study-assistant:open", { detail: goalId }))
      }
    >
      问备考助手
    </button>
  );
}
