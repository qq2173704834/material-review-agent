"use client";

import { useEffect, useState, type ReactElement } from "react";

export function MistakeSearchStatus(): ReactElement {
  const [status, setStatus] = useState("检查中…");

  useEffect(() => {
    let active = true;
    void fetch("/api/practice/search-status", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return "登录后可查看此浏览器的设置状态";
        const result = (await response.json()) as { accountId?: string };
        if (!result.accountId) return "暂不可用";
        return localStorage.getItem(`mistake-semantic-search:${result.accountId}`) === "enabled"
          ? "本机语义搜索：已启用"
          : "本机语义搜索：未启用";
      })
      .catch(() => "状态暂不可用")
      .then((value) => {
        if (active) setStatus(value);
      });
    return () => {
      active = false;
    };
  }, []);

  return <p className="mt-2 text-sm leading-6 text-[#3B3558]">{status}</p>;
}
