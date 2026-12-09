# 核心代码导读

本文按一次常见的备考流程说明代码入口。建议先从页面或 API 路由向服务端实现跟读，再沿用例检查业务边界。

## 1. Agent 主流程

- 页面：`src/app/assistant/page.tsx` 及 `src/components/assistant-workspace.tsx`。
- API：`src/app/api/assistant/route.ts` 读取当前会话并校验问题；`src/lib/server/exam-assistant.ts` 的 `askExamAssistant` 组织问题上下文并分派 Agent 请求。
- 主循环：`src/lib/server/study-agent.ts` 的 `planWithStudyAgent` 读取当前用户目标、日程、练习记录与学习资源，注册允许调用的工具，并通过 AI SDK 控制工具步数。
- 提案确认：`src/lib/server/agent-plan.ts` 的 `previewPlan`、`previewSchedule` 生成预览；`confirmAgentPlan`、`confirmAgentSchedule` 只在用户确认后写入。

## 2. Agent 工具注册与执行

`planWithStudyAgent` 中的 `registered` 函数为每个工具统一定义名称、参数 Zod schema、执行函数、步数上限和事件回调。模型只能从代码注册的工具中选择；参数经 schema 校验后，由闭包内的服务端函数读取已登录用户的数据或生成提案。执行写入仍需经过单独确认路由。

适合跟读的工具示例：`searchExams` 只查已发布且适用于当前目标的公告；`proposeScheduleChanges` 先要求读取本人日程与通知原文，再形成可检查的提案。

## 3. 混合检索与引用

- 检索入口：`src/lib/server/knowledge-index.ts` 的 `retrieveKnowledge` 将内容切分并按关键词排序；配置端侧向量索引时，再合并语义排名。
- 练习取材：`src/lib/server/practice-store.ts` 的 `startPractice` 从适用学习资源中检索片段，生成题目时连同资源标识、版本和原文引用一起保存。
- 助手取材：`planWithStudyAgent` 在组织回答前检索当前考试目标可用的学习资料，并将命中的来源作为回答依据。

检索命中表示找到了候选片段；具体回答和题目还需经过引用及结构校验。

## 4. 材料检查与证据

- 执行入口：`src/app/api/tasks/[taskId]/checks/route.ts` 检查当前会话对任务的访问权限，再调用 `src/lib/server/review-runner.ts` 的 `runReviewChecks`。
- 规则和材料来源：检查器读取任务规则、已选材料及其解析文本；文件规格走确定性检查，语义项依据相关文本片段判断。
- 输出：每项结果带判定、理由与来源片段；证据不足或解析不完整时保留待确认/无法检查状态。

## 5. 出题与判分

- 出题：`src/lib/server/practice-store.ts` 的 `startPractice` 检索课程内容并生成结构化题目。发布前检查题型字段、题目数量及题目引用是否能在对应资料版本中逐字找到；不合格条目会被丢弃。
- 客观题判分：`src/domain/practice.ts` 的 `gradeObjective` 负责单选、多选、判断与填空等确定性题型。
- 提交与记录：`submitPractice` 按题型判分、保存答案与讲解；简答题使用模型结果时还会校验依据是否出现在学生答案中。
- 回归：对应单元用例位于 `tests/unit/`，端到端流程位于 `tests/platform-e2e/`。

## 阅读顺序

先读 `src/domain/` 中的输入输出类型，再读 API 路由如何取得当前用户，最后进入上述服务函数。不要把浏览器传来的用户 ID 当作权限依据；个人数据所有者来自服务端会话。
