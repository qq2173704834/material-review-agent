"use client";
import { FilePicker } from "./file-picker";
import { useEffect, useSyncExternalStore, useRef, useState, type ReactElement } from "react";
function subscribeCapability(): () => void {
  return () => {};
}
interface Recognition {
  lang: string;
  onresult:
    | ((event: { results: { [key: number]: { [key: number]: { transcript: string } } } }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
export function StudyImageInput({
  onText,
  disabled,
}: {
  onText: (text: string, photo: boolean) => void;
  disabled: boolean;
}): ReactElement {
  const [reading, setReading] = useState(false),
    [voice, setVoice] = useState(false),
    [message, setMessage] = useState(""),
    [vision, setVision] = useState(false);
  const recognition = useRef<Recognition | null>(null),
    controller = useRef<AbortController | null>(null);
  const canSpeak = useSyncExternalStore(
    subscribeCapability,
    () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    () => false,
  );
  useEffect(() => {
    const win = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const C = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (C) {
      recognition.current = new C();
    }
    return () => {
      if (recognition.current) {
        recognition.current.onresult = null;
        recognition.current.onerror = null;
        recognition.current.onend = null;
        recognition.current.abort();
      }
      controller.current?.abort();
    };
  }, []);
  async function read(file?: File): Promise<void> {
    if (!file) return;
    setReading(true);
    setMessage("");
    controller.current?.abort();
    controller.current = new AbortController();
    try {
      if (file.size > 6 * 1024 * 1024) throw Error("图片最大 6 MB。");
      const body = new FormData();
      body.set("image", file);
      if (vision) body.set("vision", "yes");
      const response = await fetch("/api/study-image", {
        method: "POST",
        body,
        signal: controller.current.signal,
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      const text = [value.text, value.visual].filter(Boolean).join("\n");
      if (text) onText(text.slice(0, 3000), true);
      setMessage(
        [value.mode, value.warning, text ? "请核对文字后发送。" : "未识别到文字，请手动输入。"]
          .filter(Boolean)
          .join(" · "),
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "图片读取失败。");
    } finally {
      setReading(false);
    }
  }
  function speak(): void {
    const api = recognition.current;
    if (!api) return;
    if (voice) {
      api.abort();
      setVoice(false);
      return;
    }
    api.lang = "zh-CN";
    api.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript;
      if (text) {
        onText(text.slice(0, 3000), false);
        setMessage("识别完成，请核对文字后发送。");
      }
    };
    api.onerror = () => {
      setVoice(false);
      setMessage("未能识别声音，请检查麦克风权限或改用文字。");
    };
    api.onend = () => setVoice(false);
    try {
      api.start();
      setVoice(true);
    } catch {
      setMessage("当前语音服务不可用。");
    }
  }
  return (
    <details className="space-y-2 rounded-[10px] text-[15px] leading-6">
      <summary className="min-h-11 font-medium text-[#4B32A8]">拍题或语音输入</summary>
      <label className="block font-medium">
        选择图片（JPG / PNG）
        <FilePicker
          accept="image/jpeg,image/png"
          disabled={disabled || reading}
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
          className="block min-h-11 w-full"
        />
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} />
        已配置视觉模型时，同时分析图表
      </label>
      {canSpeak ? (
        <button
          type="button"
          disabled={disabled || reading}
          className="button-secondary min-h-11"
          onClick={speak}
        >
          {voice ? "停止录音" : "语音转文字"}
        </button>
      ) : (
        <p className="text-[13px] text-[#5E5878]">当前浏览器可使用文字或图片提问。</p>
      )}
      <p role="status" className="text-[13px] text-[#5E5878]">
        {reading ? "正在读取图片…" : message}
      </p>
    </details>
  );
}
