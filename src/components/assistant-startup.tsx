"use client";

import { useEffect } from "react";

export function AssistantStartup(): null {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const raw = window.localStorage.getItem("study-assistant-startup");
      if (!raw) return;
      window.localStorage.removeItem("study-assistant-startup");
      try {
        const startup: unknown = JSON.parse(raw);
        if (
          typeof startup === "object" &&
          startup !== null &&
          "goalId" in startup &&
          "question" in startup &&
          typeof startup.goalId === "string" &&
          typeof startup.question === "string"
        )
          window.dispatchEvent(new CustomEvent("study-assistant:startup", { detail: startup }));
      } catch {
        window.localStorage.removeItem("study-assistant-startup");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
