"use client";
import { FilePicker } from "./file-picker";
import styles from "./photo-check.module.css";
import { useState, type ReactElement } from "react";
import type { PhotoCheck } from "@/lib/photo-spec";
export function PhotoSelfCheck({ notice }: { notice: string }): ReactElement {
  const [rules, setRules] = useState(
      notice
        .split(/[。\n]/)
        .filter((line) => /照片|证件照/.test(line))
        .join("。")
        .slice(0, 1200),
    ),
    [file, setFile] = useState<File | null>(null),
    [result, setResult] = useState<PhotoCheck[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [vision, setVision] = useState(false);
  return (
    <details className={`${styles.photoCheck} surface`}>
      <summary className="min-h-11">报名照片规格自检</summary>
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file || busy) return;
          setBusy(true);
          setResult([]);
          setMessage("");
          try {
            const body = new FormData();
            body.set("purpose", "photo");
            body.set("image", file);
            body.set("requirements", rules);
            if (vision) body.set("vision", "yes");
            const res = await fetch("/api/study-image", { method: "POST", body });
            const value = await res.json();
            if (!res.ok) throw Error(value.error);
            setResult(value.checks);
            setMessage(
              [value.visual ? "拍摄建议：" + value.visual : "", value.warning]
                .filter(Boolean)
                .join(" "),
            );
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "请重试。");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block">
          公告中的照片要求
          <textarea
            required
            value={rules}
            maxLength={5000}
            placeholder="例如 JPG，宽 295 × 高 413 像素，白底，不超过 100 KB"
            className="block w-full rounded border p-2"
            onChange={(e) => {
              setRules(e.target.value);
              setResult([]);
            }}
          />
        </label>
        <FilePicker
          aria-label="选择报名照片"
          accept="image/png,image/jpeg"
          required
          className="block w-full min-h-11"
          onChange={(e) => {
            setFile(e.target.files?.[0] || null);
            setResult([]);
          }}
        />
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} />
          使用已配置的视觉模型查看拍摄建议
        </label>
        <button disabled={busy} className="button-secondary min-h-11">
          {busy ? "正在检查…" : "检查照片"}
        </button>
      </form>
      <ul className={styles.resultList}>
        {result.map((r, i) => (
          <li key={i} className={styles.resultRow}>
            <span>{r.requirement}</span>
            <span>{r.actual}</span>
            <span className={styles.verdict}>{r.verdict}</span>
          </li>
        ))}
      </ul>
      <p role="status">{message}</p>
    </details>
  );
}
