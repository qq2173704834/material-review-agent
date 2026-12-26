"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Code2,
  GraduationCap,
  Landmark,
  Languages,
  LibraryBig,
  Trophy,
} from "lucide-react";
import type { ComponentType, ReactElement } from "react";
import { EXAM_CATEGORIES } from "@/domain/exam-catalog";
import styles from "./learning/learning-shelf.module.css";

type CoverTheme =
  "language" | "code" | "finance" | "advance" | "publicBase" | "competition" | "unknown";

const CATEGORY_GROUPS: Record<string, string> = Object.fromEntries(
  EXAM_CATEGORIES.map(([id, , group]) => [id, group]),
);

function themeFor(category: string, label: string, subject?: string): CoverTheme {
  if (/竞赛/u.test(subject ?? "") || /竞赛/u.test(label)) return "competition";
  if (category === "education-local") return "publicBase";
  const group = CATEGORY_GROUPS[category] ?? "";
  if (group === "语言" || group === "留学语言" || group === "专业外语") return "language";
  if (group === "计算机" || group === "技术认证") return "code";
  if (group === "财经" || group === "国际财经") return "finance";
  if (group === "升学" || group === "留学升学") return "advance";
  return "unknown";
}

const THEME_ICON: Record<CoverTheme, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  language: Languages,
  code: Code2,
  finance: Landmark,
  advance: GraduationCap,
  publicBase: LibraryBig,
  competition: Trophy,
  unknown: BookOpen,
};

const THEME_CLASS: Record<CoverTheme, string> = {
  language: styles.language ?? "",
  code: styles.code ?? "",
  finance: styles.finance ?? "",
  advance: styles.advance ?? "",
  publicBase: styles.publicBase ?? "",
  competition: styles.competition ?? "",
  unknown: styles.publicBase ?? "",
};

export function ResourceCover({
  category,
  format,
  label,
  subject,
  saved = false,
}: {
  category: string;
  format: string;
  label: string;
  subject?: string;
  saved?: boolean;
}): ReactElement {
  const theme = themeFor(category, label, subject);
  const Icon = THEME_ICON[theme];
  const [hasAnimated, setHasAnimated] = useState(false);
  const previousSaved = useRef(saved);
  useEffect(() => {
    if (previousSaved.current === saved) return;
    previousSaved.current = saved;
    setHasAnimated(true);
    const timer = setTimeout(() => setHasAnimated(false), 220);
    return () => clearTimeout(timer);
  }, [saved]);
  const bookmarkClass = saved ? (hasAnimated ? styles.bookmarkSaved : styles.bookmarkStatic) : "";
  return (
    <div className={`${styles.book} ${THEME_CLASS[theme]}`} aria-hidden="true">
      <span className={styles.bookBack} />
      <span className={styles.paperBack} />
      <span className={styles.paperFront} />
      <span className={styles.bookTop}>
        <span className={styles.spine} />
        <span className={styles.bookIcon}>
          <Icon size={28} strokeWidth={1.8} />
        </span>
        <span className={styles.bookFormat}>{format}</span>
        <span className={`${styles.bookmark} ${bookmarkClass}`} />
      </span>
    </div>
  );
}
