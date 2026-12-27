# 考试与学习

**第九届传智杯 AI WEB 网页开发挑战赛国赛作品** · 上海第二工业大学 · AI先锋

[查看国赛源码](https://github.com/qq2173704834/material-review-agent/tree/national-final) · [下载国赛源码 ZIP](https://github.com/qq2173704834/material-review-agent/archive/refs/heads/national-final.zip) · [本地运行](#本地运行) · [技术架构](#技术架构)

> 当前为 **国赛源码分支 `national-final`**。本届作品仅提供本地运行方式。

《考试与学习》是面向大学生的个人备考工作台。学生可以从一则考试公告出发，保存考试目标，把报名和复习安排加入日程，利用零散时间完成练习，并在提交材料前逐项核对通知要求。

![三维备考首页，展示群岛航线、今日任务和学习进度](docs/assets/readme/national-home.png)

_国赛版首页。图中的学习目标、任务和进度均为示例数据。_

## 从报名到复习

以大学英语六级备考为例，学生可以在同一个工作台中完成以下操作。

| 阶段       | 学生关心的问题                 | 使用方式                                                                               |
| ---------- | ------------------------------ | -------------------------------------------------------------------------------------- |
| 确定目标   | 什么时候报名，在哪里查看原文？ | 在「考试中心」查看考期和公告来源，保存目标。在「校园通知」关注本校发布的安排。         |
| 安排时间   | 这周有课，复习安排在哪天？     | 在「我的日程」查看课程和截止日期，让 AI 助手根据可用时间生成计划草案，确认后加入日程。 |
| 开始学习   | 今天只有 15 分钟，能做什么？   | 从首页的备考航线进入近期任务，选择听力或阅读练习，完成后对照原文查看答案依据。         |
| 巩固薄弱点 | 上次做错的题，这次掌握了吗？   | 查看错题和复习记录，通过同类题再次练习，按间隔复习安排回顾知识点。                     |
| 核对材料   | 提交的文件是否符合要求？       | 在「我的备考」发起材料自检，对照通知原文和文件内容查看结论，修改后复检并导出简报。     |

![我的伙伴页面，展示复习建议和同类题练习入口](docs/assets/readme/national-partner.png)

_「我的伙伴」根据上次练习中的问题推荐同类题。图中为示例数据。_

## 本地运行

准备 **Node.js 24.x** 和 **pnpm 11.25.0**。使用 Git 获取国赛分支，或解压上方的国赛源码 ZIP 后直接进入项目目录。

```bash
git clone --branch national-final --single-branch https://github.com/qq2173704834/material-review-agent.git
cd material-review-agent
```

在项目目录安装依赖。安装时跳过依赖包的自动脚本，再单独构建 SQLite 原生模块。

```bash
pnpm install --frozen-lockfile --ignore-scripts
npm rebuild better-sqlite3
```

首次启动时，将 `.env.example` 复制为 `.env.local`。如已有本地配置，请保留原文件。

```powershell
# Windows PowerShell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
pnpm dev
```

```bash
# macOS 或 Linux
cp -n .env.example .env.local
pnpm dev
```

启动后打开 [本机首页](http://127.0.0.1:3000)，选择「直接体验（无需注册）」，也可以从[评审导览](http://127.0.0.1:3000/about/judges)进入。数据库和上传文件默认保存在 `.local-data/`。

> 默认配置 `AI_MODE=mock` 使用模拟响应，体验流程无需模型密钥。示例账号中的记录仅用于演示。

### 体验材料复检

[示例材料包](docs/submission/demo-materials)包含一份通知和两版学习报告，可用于观察同一项要求在修改前后的检查结果。

1. 进入「我的备考」→「新建材料自查」，将 `notice.txt` 的内容填入通知要求。通知指定文件格式为 TXT，大小不超过 1 KB。
2. 上传 `initial/学习报告.txt` 并开始检查，查看文件大小超限的依据。
3. 换用 `revised/学习报告.txt` 复检，比较两次结果，查看文件大小是否已符合要求。

## 技术架构

| 层次       | 主要技术                                                 | 设计与实现                                                                                     |
| ---------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 页面与交互 | Next.js 16、React 19、TypeScript、Tailwind CSS、Three.js | 按需加载三维群岛，用航线呈现备考阶段。三维场景无法加载时提供平面视图。                         |
| 业务与存储 | Next.js Route Handlers、SQLite                           | 按账号组织考试目标、日程、练习记录和材料版本，关联原始公告与个人任务。                         |
| 学习助手   | AI SDK、OpenAI 兼容接口、Zod                             | 通过工具读取目标、进度和日程，校验模型返回的计划结构，学生确认后再保存。                       |
| 资料检索   | 关键词检索、可选的本地 BGE 向量检索                      | 合并关键词与语义检索的排序结果，为回答提供可追溯的资料片段。                                   |
| 材料解析   | PDF.js、Mammoth、ExcelJS、Sharp、Tesseract.js            | 从文档、表格和图片中提取内容。程序核对格式与大小，语义检查结合原文片段，证据不足时标记待确认。 |

### 学习计划如何写入日程

```mermaid
flowchart LR
    A["说明可用时间"] --> B["查询目标与日程"]
    B --> C["生成计划草案"]
    C --> D["学生勾选确认"]
    D --> E["校验草案"]
    E --> F["写入日程"]
```

助手只能使用已登记的工具。保存计划时，服务端校验草案签名、目标版本和有效期，并通过数据库事务防止重复写入。学生可根据操作回执撤销日程变更。

## 开发与验证

项目按考试、日程、学习和材料自检划分功能模块。页面与交互组件位于 [src/app](src/app) 和 [src/components](src/components)，服务端逻辑位于 [src/lib/server](src/lib/server)。开发过程中使用 Codex 和腾讯 WorkBuddy 辅助需求分析、编码与测试。

| 核心实现           | 可查阅的代码                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------- |
| 备考航线与阶段进度 | [航线组件](src/components/preparation-voyage.tsx)                                           |
| 计划草案与工具调用 | [备考助手](src/lib/server/study-agent.ts) · [模型调用](src/lib/server/model-client.ts)      |
| 学习资料检索       | [知识索引](src/lib/server/knowledge-index.ts)                                               |
| 文件解析与逐项核对 | [材料解析](src/lib/server/material-parser.ts) · [检查流程](src/lib/server/review-runner.ts) |

### 本地评测

以下结果来自仓库已有的合成样本和模拟场景，仅用于比较检索方法、核对程序行为。真实模型的回答质量和学生的学习效果需另行评估。

| 评测项目                                          | 数据与方法                                                    | 已记录结果                                   |
| ------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------- |
| [资料检索](docs/national-knowledge-evaluation.md) | 10 份合成资料、30 个固定问题，检查前 5 条结果是否包含指定资料 | 关键词检索命中率 70.0%，混合检索命中率 96.7% |
| [助手行为](docs/national-agent-evaluation.md)     | 模拟每日时长、周预算、信息缺失和只读查询等场景                | 15 个场景均通过预设行为检查                  |

<details>
<summary>开发、构建与测试命令</summary>

| 命令                       | 用途                                             |
| -------------------------- | ------------------------------------------------ |
| `pnpm check`               | 检查代码规范、类型、格式、单元测试与浏览器兼容性 |
| `pnpm build`、`pnpm start` | 构建并在本机启动生产版本                         |
| `pnpm test:install`        | 首次执行浏览器测试前安装所需浏览器               |
| `pnpm test:e2e`            | 在完成构建后运行端到端测试                       |
| `pnpm evaluate:national`   | 构建模拟版本，运行国赛评测并生成报告             |

更多说明见[测试指南](tests/README.md)、[依赖与脚本](package.json)和[环境配置](docs/environment-setup.md)。如果 SQLite 需要本地编译，Windows 需安装 Python 和 Visual Studio Build Tools 的 C++ 工作负载，Linux 需安装 Python 3、make 和 g++。

</details>

<details>
<summary>可选配置：模型接口与混合检索</summary>

- **接入模型接口**　在服务端的 `.env.local` 中设置 `AI_MODE=live`，根据服务商填写 `AI_PROVIDER`、`AI_BASE_URL`、`AI_MODEL` 和 `AI_API_KEY` 后重启。密钥仅保存在服务端。可通过 `AI_TIMEOUT_MS`、`AI_MAX_CALLS_PER_REVIEW` 和 `AI_MAX_ATTEMPTS` 控制超时、调用次数与重试。启用预算限制后，预算耗尽时可能转为模拟响应。详见[环境变量模板](.env.example)和[模型配置](docs/model-setup.md)。
- **检索学习资料**　默认采用关键词检索。执行 `pnpm model:fetch:knowledge` 获取并校验 BGE-small-zh-v1.5 量化模型，设置 `RAG_MODE=hybrid` 后重启，使用关键词与向量检索的融合排序。执行 `node scripts/evaluate-knowledge.mjs` 可复测两种方法。
- **检索材料片段**　独立设置 `RAG_MATERIAL_MODE=hybrid` 可对本次已选的材料片段重新排序，材料向量仅在当前请求中使用。

</details>

<details>
<summary>可选配置：通过 MCP 只读查询个人备考信息</summary>

本地客户端可使用标准输入输出模式，无需开放网络端口。先在应用中登录一次，再将客户端工作目录设为仓库根目录，设置 `MCP_ACCOUNT_USERNAME` 为已有账号、`REVIEW_DATA_DIR` 为应用使用的数据目录，执行 `pnpm mcp:stdio`。服务提供 `searchExams`、`myGoals`、`mySchedule` 和 `searchResources` 四项查询。

使用 HTTP 客户端时，在账号设置的「外部助手只读访问」中生成个人令牌，通过当前终端的 `MCP_TOKEN` 环境变量提供给 `node scripts/mcp-client.mjs`。默认连接本机的 `/api/mcp`，可在账号设置中撤销令牌。

</details>

## 团队信息

**AI先锋** · 费咏杰（单人团队） · 上海第二工业大学工程管理专业硕士研究生 · 指导教师 张洋
