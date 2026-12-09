import "server-only";
import { listNotices } from "./exam-store";
import { campusPublicStats } from "./campus-store";
import { learningEntries } from "./learning-store";

export interface PublicContentStats {
  countedAt: string;
  exams: number;
  schools: number;
  campusNotices: number;
  learning: number;
  officialLearning: number;
  secondaryLearning: number;
  originalLearning: number;
  unclassifiedLearning: number;
  evaluation: { materials: number; practice: number; retrievalQuestions: number };
}

export function publicContentStats(): PublicContentStats {
  const exams = listNotices();
  const campus = campusPublicStats();
  const learning = learningEntries();
  const officialLearning = learning.filter((entry) => entry.content.sourceType === "官方来源");
  const secondaryLearning = learning.filter((entry) => entry.content.sourceType === "非官方参考");
  const originalLearning = learning.filter((entry) => entry.content.permission === "自有原创");
  const classified = new Set([...officialLearning, ...secondaryLearning, ...originalLearning]);
  return {
    countedAt: new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date()),
    exams: exams.length,
    schools: campus.schools,
    campusNotices: campus.notices,
    learning: learning.length,
    officialLearning: officialLearning.length,
    secondaryLearning: secondaryLearning.length,
    originalLearning: originalLearning.length,
    unclassifiedLearning: learning.length - classified.size,
    evaluation: { materials: 30, practice: 30, retrievalQuestions: 30 },
  };
}
