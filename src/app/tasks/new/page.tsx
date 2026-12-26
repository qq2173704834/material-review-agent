import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { TaskEditor } from "@/components/task-editor";
import { Button } from "@/components/ui/button";
import { learningEntry } from "@/lib/server/learning-store";
import styles from "./new-task.module.css";

import type { Metadata } from "next";
import type { ReactElement } from "react";

export const metadata: Metadata = { title: "新建审查任务" };

export default async function NewTaskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const filters = await searchParams;
  const reference = filters.reference ? learningEntry(filters.reference) : undefined;
  const school = reference?.content.kind === "school" ? reference : undefined;
  return (
    <AppShell activePage="task-detail">
      <div className={styles.newTask}>
        <Button asChild variant="ghost" size="sm" className="mb-6 -ml-3">
          <Link href={school ? `/learn/${school.id}` : "/tasks"}>
            <ArrowLeft aria-hidden="true" />
            {school ? "返回高校参考" : "返回任务列表"}
          </Link>
        </Button>
        <div className={`${styles.header} mb-8`}>
          <p className={styles.eyebrow}>考试材料自查</p>
          <h1 className={`${styles.heading} mt-2`}>新建审查任务</h1>
          <p className={`${styles.description} mt-2`}>
            提交前，检查材料是否齐全、格式是否符合要求，及时发现需要补充或修改的地方。先选择考试要求或导入原文，再上传材料开始自查。
          </p>
        </div>
        {filters.reference && (
          <p className={`${styles.reference} mb-5`}>
            {school
              ? `已带入${school.content.title}的原始网页，保存时读取完整要求。请确认所选学校与通知。`
              : "参考内容不存在、未发布或并非高校细则，请自行选择原始要求。"}
          </p>
        )}
        <TaskEditor
          initialSource={
            school ? { name: school.content.title, url: school.content.url } : undefined
          }
        />
      </div>
    </AppShell>
  );
}
