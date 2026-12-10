"use client";

import { useEffect, useMemo, useState, type ReactElement } from "react";
import type { MistakeVectorRecord, SearchableMistake } from "@/domain/mistake-search";
import {
  EMBEDDING_MODEL_BYTES,
  mistakeFingerprint,
  rankMistakesByText,
  rankMistakesByVector,
} from "@/domain/mistake-search";

const modelId = "Xenova/bge-small-zh-v1.5";
const revision = "75c43b069aac4d136ba6bc1122f995fedcfd2781";
const queryPrefix = "为这个句子生成表示以用于检索相关文章：";

function openIndex(accountId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`mistake-vectors-${accountId}`, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("vectors", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function isSearchEnabledForAccount(accountId: string): boolean {
  try {
    return localStorage.getItem(`mistake-semantic-search:${accountId}`) === "enabled";
  } catch {
    return false;
  }
}

async function readVectors(accountId: string): Promise<MistakeVectorRecord[]> {
  const db = await openIndex(accountId);
  return new Promise((resolve, reject) => {
    const request = db.transaction("vectors").objectStore("vectors").getAll();
    request.onsuccess = () => {
      db.close();
      resolve(
        (request.result as MistakeVectorRecord[]).filter(
          (record) => record.accountId === accountId,
        ),
      );
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function writeVectors(records: MistakeVectorRecord[]): Promise<void> {
  if (!records.length) return;
  const db = await openIndex(records[0]!.accountId);
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("vectors", "readwrite");
    const store = transaction.objectStore("vectors");
    records.forEach((record) => store.put(record));
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

type Extractor = (text: string | string[], options?: object) => Promise<{ tolist(): number[][] }>;
let extractorPromise: Promise<Extractor> | undefined;

async function loadExtractor(): Promise<Extractor> {
  extractorPromise ??= (async () => {
    const runtime = await import("@huggingface/transformers");
    runtime.env.allowLocalModels = false;
    runtime.env.remoteHost = `${window.location.origin}/api/embedding-model/`;
    runtime.env.remotePathTemplate = "{model}/resolve/{revision}/";
    runtime.env.useBrowserCache = true;
    runtime.env.backends.onnx.wasm!.wasmPaths = `${window.location.origin}/api/embedding-model/runtime/`;
    const options = { revision, dtype: "q8" as const };
    let pipe;
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    let adapter: unknown = null;
    if (gpu) {
      try {
        adapter = await gpu.requestAdapter();
      } catch {
        adapter = null;
      }
    }
    if (adapter) {
      try {
        pipe = await runtime.pipeline("feature-extraction", modelId, {
          ...options,
          device: "webgpu",
        });
      } catch {
        pipe = await runtime.pipeline("feature-extraction", modelId, {
          ...options,
          device: "wasm",
        });
      }
    } else {
      pipe = await runtime.pipeline("feature-extraction", modelId, {
        ...options,
        device: "wasm",
      });
    }
    return (text, options) => pipe(text, options) as Promise<{ tolist(): number[][] }>;
  })();
  return extractorPromise;
}

async function embed(extractor: Extractor, texts: string[]): Promise<number[][]> {
  const result = await extractor(texts, { pooling: "cls", normalize: true });
  return result.tolist();
}

export function MistakeSemanticSearch({
  accountId,
  mistakes,
  onVisibleChange,
}: {
  accountId: string;
  mistakes: SearchableMistake[];
  onVisibleChange: (ids: string[] | null) => void;
}): ReactElement {
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<MistakeVectorRecord[]>([]);
  const [extractor, setExtractor] = useState<Extractor>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("关键词搜索");
  const [enabled, setEnabled] = useState(false);
  const current = useMemo(() => new Map(mistakes.map((item) => [item.id, item])), [mistakes]);

  useEffect(() => {
    let active = true;
    if (isSearchEnabledForAccount(accountId)) {
      void Promise.resolve()
        .then(() => {
          if (active) setBusy(true);
          return loadExtractor();
        })
        .then((pipe) => {
          if (!active) return;
          setExtractor(() => pipe);
          setEnabled(true);
          setStatus("本机语义搜索已启用");
        })
        .catch(() => {
          try {
            localStorage.removeItem(`mistake-semantic-search:${accountId}`);
          } catch {
            // The preference is optional when browser storage is unavailable.
          }
          if (active) setStatus("模型未就绪，继续使用关键词搜索");
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    }
    void readVectors(accountId)
      .then((saved) => {
        if (!active) return;
        const valid = saved.filter((record) => {
          const item = current.get(record.id);
          return item && record.fingerprint === mistakeFingerprint(item);
        });
        setRecords(valid);
        if (valid.length) setStatus("本机语义搜索已就绪");
      })
      .catch(() => {
        if (active) setStatus("本机存储不可用，使用关键词搜索");
      });
    return () => {
      active = false;
    };
  }, [accountId, current]);

  useEffect(() => {
    let active = true;
    const text = query.trim();
    if (!text) {
      onVisibleChange(null);
      return () => {
        active = false;
      };
    }
    if (!enabled || !extractor) {
      onVisibleChange(rankMistakesByText(text, mistakes));
      return () => {
        active = false;
      };
    }
    void (async () => {
      try {
        setStatus("正在本机检索…");
        const fresh = mistakes.filter(
          (item) =>
            !records.some(
              (record) => record.id === item.id && record.fingerprint === mistakeFingerprint(item),
            ),
        );
        const vectors = fresh.length
          ? await embed(
              extractor,
              fresh.map((item) => item.stem + " " + item.topic),
            )
          : [];
        const added = fresh.map((item, index) => ({
          id: item.id,
          accountId,
          fingerprint: mistakeFingerprint(item),
          vector: vectors[index]!,
        }));
        if (added.length) {
          await writeVectors(added);
          if (!active) return;
          setRecords((previous) => [
            ...previous.filter((record) => !added.some((item) => item.id === record.id)),
            ...added,
          ]);
        }
        const [queryVector] = await embed(extractor, [queryPrefix + text]);
        if (!active || !queryVector) return;
        const all = [...records.filter((record) => current.has(record.id)), ...added];
        onVisibleChange(rankMistakesByVector(queryVector, all));
        setStatus("本机语义搜索 · 内容未发送到服务器");
      } catch {
        if (!active) return;
        onVisibleChange(rankMistakesByText(text, mistakes));
        setStatus("语义搜索暂不可用，已切换关键词搜索");
      }
    })();
    return () => {
      active = false;
    };
  }, [accountId, current, enabled, extractor, mistakes, onVisibleChange, query, records]);

  async function enable(): Promise<void> {
    setBusy(true);
    setStatus("正在下载并准备本机模型…");
    try {
      const pipe = await loadExtractor();
      setExtractor(() => pipe);
      setEnabled(true);
      try {
        localStorage.setItem(`mistake-semantic-search:${accountId}`, "enabled");
      } catch {
        // Search remains available for this page even when preference storage is blocked.
      }
      setStatus("模型已准备，本机语义搜索已启用");
    } catch (error) {
      console.error("本机语义模型加载失败", error);
      extractorPromise = undefined;
      try {
        localStorage.removeItem(`mistake-semantic-search:${accountId}`);
      } catch {
        // The preference is optional when browser storage is unavailable.
      }
      setStatus("模型无法加载，继续使用关键词搜索");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <label className="block text-sm font-medium" htmlFor="mistake-search">
        搜索错题
      </label>
      <input
        id="mistake-search"
        value={query}
        maxLength={120}
        onChange={(event) => setQuery(event.target.value)}
        className="min-h-11 w-full rounded-lg border border-border bg-background px-3"
        placeholder="输入知识点或题目内容"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          className="text-xs text-muted-foreground"
          role="status"
          data-testid="mistake-search-status"
        >
          {status}
        </p>
        {!enabled && (
          <button
            type="button"
            className="button-secondary min-h-11"
            disabled={busy}
            onClick={() => void enable()}
          >
            {busy
              ? "准备中…"
              : `启用本机语义搜索（约 ${Math.ceil(EMBEDDING_MODEL_BYTES / 1_000_000)} MB）`}
          </button>
        )}
      </div>
      {!enabled && (
        <p className="text-xs text-muted-foreground">
          启用后模型会保存在此浏览器，搜索内容仅在本机处理。
        </p>
      )}
    </div>
  );
}
