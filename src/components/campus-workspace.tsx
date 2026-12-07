"use client";
import dynamic from "next/dynamic";
export const CampusHub = dynamic(() => import("./campus-hub").then((module) => module.CampusHub), {
  ssr: false,
  loading: () => (
    <p role="status" className="p-4">
      正在读取校园安排…
    </p>
  ),
});
