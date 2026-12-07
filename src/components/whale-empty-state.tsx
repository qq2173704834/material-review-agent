import { AssistantMascot } from "./assistant-mascot";
import type { ReactElement, ReactNode } from "react";

export function WhaleEmptyState({
  message,
  children,
}: {
  message: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="whale-empty">
      <AssistantMascot />
      <p>{message}</p>
      <div>{children}</div>
    </div>
  );
}
