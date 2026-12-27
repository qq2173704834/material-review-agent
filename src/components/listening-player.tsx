"use client";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";

interface SpeakerTurn {
  speaker: string;
  text: string;
}

function parseSpeakerTurns(script: string): SpeakerTurn[] {
  const turns = script
    .split(/\n+/u)
    .map((line) => {
      const match = line.match(/^\s*([^:]{1,30}):\s*(.+)$/u);
      return match ? { speaker: match[1]!.trim(), text: match[2]!.trim() } : undefined;
    })
    .filter((turn): turn is SpeakerTurn => !!turn);
  return turns.length ? turns : [{ speaker: "", text: script }];
}

export function ListeningPlayer({
  script,
  revealed = false,
}: {
  script: string;
  revealed?: boolean;
}): ReactElement {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [rate, setRate] = useState(1);
  const [playback, setPlayback] = useState<"idle" | "playing" | "paused">("idle");
  const generation = useRef(0);
  const speakTurnRef = useRef<(index: number, token: number) => void>(() => undefined);
  const turns = parseSpeakerTurns(script);
  const englishVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en"));
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const refresh = (): void => setVoices(synth.getVoices());
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.cancel();
      synth.removeEventListener("voiceschanged", refresh);
    };
  }, []);
  const speakTurn = useCallback(
    (index: number, token: number): void => {
      if (token !== generation.current) return;
      if (index >= turns.length) {
        setPlayback("idle");
        return;
      }
      const utterance = new SpeechSynthesisUtterance(turns[index]!.text);
      utterance.lang = "en-US";
      utterance.rate = rate;
      if (englishVoices.length) utterance.voice = englishVoices[index % englishVoices.length]!;
      utterance.onend = () => speakTurnRef.current(index + 1, token);
      utterance.onerror = () => {
        if (token === generation.current) setPlayback("idle");
      };
      window.speechSynthesis.speak(utterance);
    },
    [englishVoices, rate, turns],
  );
  useEffect(() => {
    speakTurnRef.current = speakTurn;
  }, [speakTurn]);
  const start = useCallback(
    (fromStart: boolean): void => {
      if (!("speechSynthesis" in window) || !englishVoices.length) return;
      if (!fromStart && playback === "paused") {
        window.speechSynthesis.resume();
        setPlayback("playing");
        return;
      }
      generation.current++;
      window.speechSynthesis.cancel();
      setPlayback("playing");
      speakTurn(0, generation.current);
    },
    [englishVoices.length, playback, speakTurn],
  );
  const available =
    typeof window !== "undefined" && "speechSynthesis" in window && englishVoices.length > 0;

  return (
    <section aria-label="听力朗读" className="space-y-2 rounded-xl bg-violet-50/70 p-3">
      {available ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="button-primary min-h-11"
            aria-label="从头播放听力原文"
            onClick={() => start(true)}
          >
            重播
          </button>
          {playback === "playing" ? (
            <button
              type="button"
              className="button-secondary min-h-11"
              aria-label="暂停朗读"
              onClick={() => {
                window.speechSynthesis.pause();
                setPlayback("paused");
              }}
            >
              暂停
            </button>
          ) : (
            <button
              type="button"
              className="button-secondary min-h-11"
              aria-label={playback === "paused" ? "继续朗读" : "播放听力原文"}
              onClick={() => start(false)}
            >
              {playback === "paused" ? "继续" : "播放"}
            </button>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            语速
            <select
              className="min-h-10 rounded-lg border bg-white px-2"
              value={rate}
              onChange={(event) => setRate(Number(event.target.value))}
              aria-label="朗读语速"
            >
              <option value={0.8}>0.8×</option>
              <option value={1}>1.0×</option>
              <option value={1.2}>1.2×</option>
            </select>
          </label>
          <span role="status" className="text-sm text-muted-foreground">
            {playback === "playing" ? "正在朗读" : playback === "paused" ? "已暂停" : "英文朗读"}
          </span>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          当前浏览器无法朗读，请展开对话。
        </p>
      )}
      {(
        <details>
          <summary className="min-h-10 cursor-pointer text-sm">{revealed ? "查看听力原文" : "展开对话文本"}</summary>
          <p className="whitespace-pre-wrap rounded-lg bg-white p-3 text-sm leading-6">{script}</p>
        </details>
      )}
    </section>
  );
}
