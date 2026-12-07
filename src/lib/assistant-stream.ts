import type { AgentStep } from "../domain/agent-plan";
import type { AssistantAnswer } from "../domain/assistant";

export type AssistantEvent =
  | { type: "waiting" }
  | { type: "step"; step: AgentStep; running: boolean }
  | { type: "text"; text: string }
  | { type: "done"; answer: AssistantAnswer }
  | { type: "error"; message: string };
export async function readAssistantStream(
  response: Response,
  onEvent: (event: AssistantEvent) => void,
): Promise<AssistantAnswer> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("无法读取回答，请重试。");
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let end = buffer.indexOf("\n\n");
      while (end >= 0) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (frame.startsWith("data: ")) {
          const event: AssistantEvent = JSON.parse(frame.slice(6));
          if (event.type === "error") throw new Error(event.message);
          onEvent(event);
          if (event.type === "done") return event.answer;
        }
        end = buffer.indexOf("\n\n");
      }
      if (done) throw new Error("连接中断，请重试。");
    }
  } finally {
    reader.releaseLock();
  }
}
