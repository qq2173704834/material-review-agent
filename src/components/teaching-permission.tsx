import { ShieldCheck } from "lucide-react";
import type { ReactElement } from "react";
import type { TeachingAction } from "@/lib/teaching-receipt";
import styles from "./teaching-permission.module.css";

export function TeachingPermission({
  action,
  confirmed,
  onChange,
  locked,
  status,
}: {
  action: TeachingAction;
  confirmed: boolean;
  onChange: (checked: boolean) => void;
  locked: boolean;
  status: string;
}): ReactElement {
  const coach = action === "coach";
  return (
    <div className={styles.card}>
      <div className={styles.status} aria-live="polite">
        <ShieldCheck size={19} aria-hidden />
        <span>{status || (coach ? "本地规则观察" : "本地示例与原句")}</span>
      </div>
      {!locked && (
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => onChange(event.target.checked)}
          />
          <span>
            <strong>仅本次允许外部 AI {coach ? "分析" : "拆解"}</strong>
            <span className={styles.detail}>
              {coach
                ? "发送上方错题的题干、你的作答、参考答案和是否同属最近一次练习。题号改用临时编号。"
                : "只发送输入框中的英文句子，请先移除个人信息。"}
            </span>
          </span>
        </label>
      )}
    </div>
  );
}
