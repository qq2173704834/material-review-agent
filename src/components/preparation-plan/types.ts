import type { PrepState } from "@/domain/preparation";

export interface SendResult {
  ok: boolean;
  error: string;
  state?: PrepState;
}

export type SendCommand = (
  command: unknown,
  options?: { successMessage?: string },
) => Promise<SendResult>;
