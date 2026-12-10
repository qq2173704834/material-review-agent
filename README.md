# 考试与学习

**面向在校大学生的个人备考中心，让考试信息、学习安排和材料准备衔接起来。**

[在线体验](https://43-135-50-146.sslip.io)（通过入口验证后可免注册体验） · [演示视频](https://www.bilibili.com/video/BV1Cssg6AEPu/) · [安装运行](#安装运行指南) · [技术文档 PDF](docs/submission/technical-document-national-draft.pdf)

**本地合成评测**：材料 30 份，埋错漏报 0/10、合格误报 0/20；练习引用逐字命中 30/30。检索集 30 条问题的 Recall@5：关键词 0.700，混合检索 0.967。以上为模拟/合成样本结果，不代表真实模型整体效果。

**数据规模快照**：国赛开发分支隔离验收服务端实测：考试公告 0 条、已有公开通知的学校 9 所、校园通知 202 条、学习条目 311 条（官方来源 38、非官方参考 156、原创 149；分类可能重叠）。材料、练习和检索评测样本各 30 条，均为合成样本。不同部署环境的数据会变化，评审导览页按服务端数据库实时统计并显示统计时间。

### 现场验证路径（入口验证后可直接体验）

| 你会看到什么                         | 怎么触发                                                                |
| ------------------------------------ | ----------------------------------------------------------------------- |
| 个人目标与备考航线                   | 首页点击“直接体验（无需注册）”，查看我的考试进度与本周安排              |
| Agent 工具步骤、资料来源和待确认计划 | 在助手中输入“帮我安排这周的复习”，查看步骤与提案卡                      |
| 练习判分或材料自检的结论与依据       | 按[评审导览](src/app/about/judges/page.tsx)的体验路线进入练习或材料自检 |

![考试与学习首页：考试入口、本校通知与本人近期事项](docs/assets/readme/home.png)

## 项目介绍

考试报名、学校通知、课程安排和学习资料分散在不同网站与消息中。找到信息后，还需要记住报名时间、安排学习任务，并按通知准备文件。

“考试与学习”将这些步骤放到同一个网站中：从考试公告建立个人目标，把报名、考试和作业截止时间纳入日程，结合目标查找资料或咨询 AI，再在提交前检查材料是否满足要求。

项目围绕两类需求展开：

- **把信息转化为行动**：连接考试公告、校园通知、个人目标、日程和学习记录。
- **减少材料准备中的遗漏**：从具体通知中整理要求，对照上传材料逐项检查，提供问题依据并支持修改复检。

典型使用路径：**发现考试 → 保存目标 → 安排日程 → 学习与咨询 → 材料自检 → 修改复检**。

## 核心功能

| 功能     | 可以做什么                                                                 |
| -------- | -------------------------------------------------------------------------- |
| 考试发现 | 搜索与筛选考试，查看报名状态、截止倒计时、公告及来源，收藏关注的考试       |
| 我的备考 | 保存考试目标、考期和学习偏好，查看备考路线、待办及学习记录                 |
| 我的日程 | 管理报名、考试、课程考试和作业截止事项，使用日历查看安排，补充时间待定事项 |
| 校园通知 | 按学校名称选择关注学校，浏览已接入来源的公开通知，收藏并关联个人日程       |
| 学习资源 | 按考试目标查找资料、收藏资源、标记已看，并衔接学习计划                     |
| AI 助手  | 咨询考试与学习问题，结合所选目标和站内资料组织回答，查看对应来源           |
| 材料自检 | 导入通知要求、上传文件、查看结论与依据，更新材料后复检并导出报告           |

## 评分项对照

| 评分项         | 权重 | 项目落点                                   | 可验证入口                                | 主要代码                                                                |
| -------------- | ---: | ------------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------- |
| 大模型集成质量 |   8% | 兼容模型接口、结构化输出及结果校验         | [AI 助手](src/app/page.tsx)               | `src/lib/server/model-client.ts`                                        |
| Agent / 工作流 |   8% | 读取目标、进度和日程，提出需确认的计划     | [首页与 Agent](src/app/page.tsx)          | `src/lib/server/study-agent.ts`                                         |
| RAG 技术应用   |   6% | 检索学习内容并随回答提供出处               | [学习资源](src/app/learn/page.tsx)        | `src/lib/server/knowledge-index.ts`                                     |
| 多模态能力     |   5% | 语音输入、听力朗读、OCR 与长难句拆解       | [学习资源](src/app/learn/page.tsx)        | `src/app/learn/sentence/page.tsx`、`src/lib/server/material-parser.ts`  |
| AI 安全与可控  |   4% | 引用校验、指令隔离、证据不足时不确认结论   | [材料自检](src/app/tasks/new/page.tsx)    | `src/lib/server/review-runner.ts`                                       |
| 工具调用       |   4% | Agent 从已登记工具中选择，由程序校验与执行 | [Agent 入口](src/app/page.tsx)            | `src/lib/server/study-agent.ts`                                         |
| 创新性         |  25% | 备考航线、可操作卡片、长难句动画           | [备考航线](src/app/me/voyage/page.tsx)    | `src/components/preparation-voyage.tsx`                                 |
| 前端工程质量   |  10% | 响应式页面、组件和性能核对                 | [评审导览](src/app/about/judges/page.tsx) | `src/components/`、`tests/`                                             |
| 实用性         |  10% | 串联考试、目标、日程、学习与材料准备       | [考试中心](src/app/exams/page.tsx)        | `src/app/exams/`、`src/lib/server/`                                     |
| 用户体验       |  10% | 进度概览、移动端导航与练习反馈             | [练习](src/app/practice/page.tsx)         | `src/components/app-shell.tsx`、`src/components/preparation-voyage.tsx` |

> 评测数据与当前模型、检索和浏览器能力状态见[评审导览](src/app/about/judges/page.tsx)及[本地评测报告](docs/national/review/B9/质量评测报告.md)。未实际测量的指标保持待补充。

### 考试材料自检

材料自检帮助用户在提交报名材料、学习报告或申请文件前，按具体通知完成一次自我检查。

1. **提供检查要求**：粘贴通知正文、导入要求文件，或选择已收藏的考试公告。
2. **上传待查材料**：读取文件内容，整理要求与材料的对应关系。
3. **查看检查结果**：先看整体结论和需修改项，再按需展开通知原文与材料证据。
4. **修改并复检**：上传修订文件后提示重新检查，保留历史记录，并支持导出结果报告。

文件格式、大小、数量等明确属性由程序核对；需要理解文本的内容要求，由模型结合检索到的材料片段处理。每项结果区分通过、未通过、待确认、无法检查和不适用。

支持 PDF、DOCX、TXT、Markdown、JSON、YAML、XLSX、CSV、JPG/JPEG、PNG，并提供 ZIP、MP4/WebM/MOV 视频及公开链接的处理入口。

<details>
<summary>查看材料自检界面</summary>

![材料自检准备页：通知要求、文件上传与开始检查](docs/submission/technical-assets/review-prepare.png)

</details>

<details>
<summary>查看校园通知界面</summary>

![校园通知：学校来源、通知列表、收藏与加入日程](docs/submission/technical-assets/campus.png)

</details>

## 技术架构

项目采用 Next.js App Router 统一组织页面和服务端接口。浏览器负责交互与结果展示，服务端处理认证、内容管理、文件解析、检索和模型调用；SQLite 与独立文件目录保存业务数据和材料原件。

```mermaid
flowchart TB
    Browser["浏览器 · React / TypeScript / Tailwind CSS"] --> App["Next.js 页面与服务端接口"]
    App --> Business["账号、考试、校园、目标与日程"]
    App --> Review["材料解析、OCR、检索与检查"]
    Business --> Storage[("SQLite 与材料文件目录")]
    Review --> Storage
    Business --> Sources["公开考试与校园来源"]
    Business --> AI["AI SDK / DeepSeek 兼容接口"]
    Review --> AI
```

| 层次       | 技术与职责                                                                          |
| ---------- | ----------------------------------------------------------------------------------- |
| 页面与交互 | React、TypeScript、Tailwind CSS、Radix UI、Lucide；组织考试、备考、日程与自检界面   |
| 服务端     | Next.js Route Handlers、Node.js；处理账号、数据访问、采集和业务流程                 |
| 数据存储   | SQLite（better-sqlite3）；保存账号、公告、个人记录与执行快照，原件保存在材料目录    |
| 文件处理   | PDF.js、Mammoth、ExcelJS、Tesseract.js、Sharp、FFmpeg/FFprobe；读取文档、图片与视频 |
| AI 接入    | Vercel AI SDK、OpenAI 兼容适配器、Zod；组织模型请求并校验结构化输出                 |
| 测试与部署 | Node.js test runner、Playwright、axe；Docker 运行应用，Caddy 提供 HTTPS 代理        |

### 页面、组件与数据接口

```mermaid
flowchart LR
    Home[首页 / 我的备考] --> PrepUI[备考概览与航线组件]
    PrepUI --> PrepAPI[目标 / 计划 / 日程 API]
    Exams[考试中心] --> ExamUI[考试卡片与筛选]
    ExamUI --> ExamAPI[公告 API]
    Campus[校园通知] --> CampusUI[学校选择与通知列表]
    CampusUI --> CampusAPI[校园 API]
    Learn[学习资源与练习] --> LearnUI[资源列表 / 练习组件]
    LearnUI --> LearnAPI[学习 / 练习 API]
    Assistant[AI 助手] --> AgentUI[对话、步骤与操作卡片]
    AgentUI --> AssistantAPI[助手 / 确认 API]
    Material[材料自检] --> ReviewUI[任务、材料与检查结果组件]
    ReviewUI --> ReviewAPI[任务 / 规则 / 材料 / 检查 API]
```

### AI 请求与安全检查流程

```mermaid
flowchart LR
    Question[用户问题或检查任务] --> Session[服务端会话与归属校验]
    Session --> Retrieval[检索适用资料与原文片段]
    Retrieval --> Model[模型选择已注册工具或生成结构化结果]
    Model --> Program[程序校验参数、规格、结构与引用]
    Program --> Proposal[写操作形成待确认提案]
    Proposal --> Confirm[用户确认后由服务端执行]
    Program --> Evidence[结论附来源或材料证据]
```

### AI 技术方案

- **自然语言理解与结构化抽取**：将通知中的材料要求整理为带适用条件、检查参数和原文出处的规则。
- **检索增强生成（RAG）**：按问题或检查要求，从站内资料和材料文本中检索相关片段，再提供给模型组织回答或判断。当前采用关键词、中文二字组及相邻上下文检索。
- **OCR 文字识别**：读取图片与扫描 PDF 中的中英文文字，保留页码、段落和识别区域，供后续检索与证据定位使用。
- **程序与模型协同检查**：程序处理可计算的规格与数值，模型处理文本语义；输出经 Zod 校验，引用需能对应本轮来源或材料。

模型通过服务端兼容接口接入，可通过环境变量配置服务商、接口地址和模型 ID。输入变化后，系统根据规则、来源、背景、材料及执行配置判断复检范围，复用依赖未变的有效结果。

## 安装运行指南

### 在线访问

网站地址：**[https://43-135-50-146.sslip.io](https://43-135-50-146.sslip.io)**

1. 打开网址，先完成浏览器弹出的**入口验证**。验证信息见随作品提供的《访问方式及测试账号》说明。
2. 进入网站后，使用该说明中的**站内测试账号**登录，也可以注册自己的用户名和密码。
3. 登录后从“考试中心”查找考试，在“我的备考”保存目标；学校通知、学习资源和 AI 助手可从对应入口使用。
4. 体验材料自检时，进入“我的备考”，点击**新建材料自查**，填写要求、上传文件并开始检查。

入口验证与站内账号登录是两个步骤，按访问说明分别填写。

### 本地启动

#### 1. 准备环境

- **Node.js 24.x**。
- **pnpm 11.25.0**，可执行 `npm install --global pnpm@11.25.0` 安装。
- **Git**，用于获取源码。

SQLite 使用原生模块。需要本地编译时，Windows 安装 Python 与 Visual Studio Build Tools 的 C++ 工作负载；Linux 安装 Python 3、make 和 g++。详细依赖见[环境配置说明](docs/environment-setup.md)。

#### 2. 获取项目并安装依赖

```sh
git clone https://github.com/qq2173704834/material-review-agent.git
cd material-review-agent
pnpm install --frozen-lockfile
npm rebuild better-sqlite3
```

项目对依赖构建脚本采用显式执行策略，因此首次安装后需单独构建 SQLite 原生模块。

#### 3. 创建环境文件并启动

Windows PowerShell：

```powershell
Copy-Item .env.example .env.local
pnpm dev
```

Windows CMD 的复制命令为 `copy .env.example .env.local`；macOS/Linux 为 `cp .env.example .env.local`，随后同样执行 `pnpm dev`。

打开 **[http://127.0.0.1:3000](http://127.0.0.1:3000)**，注册用户名和密码，保存恢复码后登录。首次运行会创建数据库，默认数据目录为 `.local-data/`。

模板默认 `AI_MODE=mock`，无需模型密钥即可体验页面和材料检查流程；设置真实模型后可使用 AI 生成与语义检查。

<details>
<summary>首次体验：导入仓库中的考试公告</summary>

校园通知和学习资料包含随项目提供的公开数据。全新数据库中的考试公告，可以从仓库快照导入：

```sh
node scripts/import-official-notices.mjs --apply
node scripts/import-official-notices.mjs --batch expansion --apply
```

脚本读取仓库中的既有公告快照并保存至本地数据库；已有公告会跳过。导入内容保留原考期和日期，可用于体验公告、目标与日程关联。使用自定义数据目录时，为命令补充 `--data-dir 目录路径`。

后续可在管理后台配置来源、采集新公告并审核发布。

</details>

### 配置真实 AI

在 `.env.local` 中填写模型服务信息。以下沿用项目模板的 DeepSeek 配置，模型 ID 按控制台实际可用项调整：

```dotenv
AI_MODE=live
AI_PROVIDER=deepseek
AI_BASE_URL=https://api.deepseek.com
AI_MODEL=deepseek-flash
AI_API_KEY=your_api_key
```

保存后重启应用。密钥仅由服务端读取，放在本地环境文件中。调用上限、超时与其他配置项见[环境变量模板](.env.example)和[模型配置说明](docs/model-setup.md)。

### 生产运行与部署

本机生产运行：

```sh
pnpm build
pnpm start
```

服务器部署提供 [Dockerfile](deploy/Dockerfile) 和 [Compose 模板](deploy/compose.yaml)，采用应用容器、Caddy HTTPS 代理及独立数据卷。部署需要配置访问域名、`APP_PUBLIC_ORIGIN` 和环境文件；完整步骤见[环境配置与部署说明](docs/environment-setup.md#docker部署)。

视频材料使用 FFmpeg/FFprobe。Windows x64 提供对应可选依赖；其他平台通过 `FFMPEG_PATH` 和 `FFPROBE_PATH` 配置工具路径，Docker 镜像已安装这两个工具。

## 开发与测试

| 命令                        | 用途                                       |
| --------------------------- | ------------------------------------------ |
| `pnpm dev`                  | 启动本地开发服务                           |
| `pnpm build` / `pnpm start` | 构建并运行生产版本                         |
| `pnpm lint`                 | ESLint 检查                                |
| `pnpm typecheck`            | 路由类型生成与 TypeScript 类型检查         |
| `pnpm test:unit`            | 运行单元测试                               |
| `pnpm test:e2e`             | 验证页面交互与材料自检流程                 |
| `pnpm test:platform`        | 验证账号与平台业务流程                     |
| `pnpm test:model`           | 使用本机受控模型服务验证 AI 接入与审查流程 |

浏览器测试先执行 `pnpm test:install` 安装浏览器，再执行 `pnpm build`。测试使用独立数据目录和合成样例，更多命令与场景见[测试说明](tests/README.md)。

## 项目结构

```text
src/
  app/            页面与 API 路由
  components/     功能组件与交互界面
  domain/         业务类型、数据契约与公开参考数据
  lib/            规则、检索、日期和其他业务逻辑
    server/       认证、存储、采集、解析与模型调用
public/           字体等静态资源
data/             公开数据快照与核对记录
tests/            单元测试、浏览器测试与合成样例
scripts/          数据维护、运行与工程工具
deploy/           Docker、HTTPS 与运维配置模板
docs/             技术、环境和使用文档
```

## 文档导航

- [技术文档 PDF](docs/submission/technical-document-national-draft.pdf) · [可编辑 Markdown 源稿](docs/submission/technical-document.md)：需求分析、架构设计、AI 方案、核心实现与测试部署。
- [环境配置说明](docs/environment-setup.md)：本地环境、原生依赖、环境变量与 Docker 部署。
- [模型配置说明](docs/model-setup.md)：兼容接口接入、超时和调用控制。
- [测试说明](tests/README.md)：测试模式、运行方法与场景组织。
- [依赖清单](package.json) · [依赖锁文件](pnpm-lock.yaml) · [依赖构建策略](pnpm-workspace.yaml)。

## 团队信息

本项目为第九届传智杯 AI Web 参赛作品，由 **AI先锋** 团队开发。

| 项目     | 信息               |
| -------- | ------------------ |
| 团队名称 | AI先锋             |
| 参赛成员 | 费咏杰（单人团队） |
| 所属院校 | 上海第二工业大学   |
| 所属专业 | 工程管理           |
| 学历     | 硕士研究生         |
| 指导教师 | 张洋               |

项目使用 Next.js、React、SQLite、AI SDK 及文档解析等开源组件构建，具体依赖与版本见仓库清单。

## 已知边界与诚实声明

- 未配置独立视觉模型时，图片仅通过现有 OCR 识别文字；图表语义理解未接入。
- 语音输入和讲解朗读依赖浏览器能力，未配置外部语音服务。
- 本地混合检索使用 BGE-small-zh-v1.5 与 SQLite；当前内容规模没有独立向量数据库。
- 评测数字来自开发过程中编写的合成样本；国赛分支尚未运行真实模型效果评测。
- 同学试用的人数、完成率和入口寻找时间尚无实测记录，不作为验证结果展示。
- 项目使用 AI 编程代理协助实现和整理；团队需审阅代码并能说明关键逻辑。

## 国赛版的本地体验

在模拟模式下，登录页的“一键体验六级备考示例”会创建独立学生账号。首页提供目标、练习、备考助手和材料自检入口。示例账号可在首页重置练习和目标。创建评审账号时，在本地环境中设置 `REVIEWER_USERNAME` 与 `REVIEWER_PASSWORD`，使用与网站相同的 `REVIEW_DATA_DIR` 执行 `node scripts/reviewer-account.mjs`。首次登录后点击“重置示例数据”。

账号设置中的“外部助手只读访问”可生成个人令牌。复制到当前终端的 `MCP_TOKEN` 环境变量后运行 `node scripts/mcp-client.mjs`，客户端会连接本机 3000 端口、列出工具并查询本人目标。其他地址通过 `MCP_URL` 指定。外部客户端选择 Streamable HTTP，地址使用网站的 `/api/mcp`，请求头采用 Bearer 令牌。撤销后令牌立即失效。

### 本机 stdio MCP（只读）

本机 MCP 服务不需要生成令牌，也不会开放网络端口。先用目标账号登录网站一次以初始化数据库，再在 MCP 客户端配置中添加：

```json
{
  "mcpServers": {
    "exam-study-local": {
      "command": "pnpm",
      "args": ["mcp:stdio"],
      "cwd": "E:\\Projects\\material-review-agent",
      "env": {
        "MCP_ACCOUNT_USERNAME": "本机账号用户名",
        "REVIEW_DATA_DIR": "本机数据目录"
      }
    }
  }
}
```

把 `cwd` 改成本地仓库目录，`REVIEW_DATA_DIR` 改成网站当前使用的数据目录；两者需与本机环境一致。服务仅提供 `searchExams`、`myGoals`、`mySchedule`、`searchResources` 四项查询，不含写入工具。截图中的目标为自动生成的隔离样例数据。

![本机 stdio MCP 只读服务连接与查询结果](docs/national/review/B10/nat12-mcp-stdio.png)

本地中文知识检索使用 BAAI/bge-small-zh-v1.5 量化 ONNX 模型，模型卡标注 MIT 许可。模型权重与 tokenizer 约24.5 MB，浏览器 WASM 运行时约21.6 MB，首次启用合计约46.1 MB（页面按约47 MB提示）。执行 `node scripts/fetch-embedding-model.mjs` 获取并校验文件，网络需要时可加 `--mirror`。设置 `RAG_MODE=hybrid` 后重启服务即可使用。默认缓存位于数据目录的 `models/bge-small-zh-v1.5`。执行 `node scripts/evaluate-knowledge.mjs` 可复测关键词与混合检索。独立设置 `RAG_MATERIAL_MODE=hybrid` 可在同一批已选择的材料片段内重新排序，材料向量只在请求期间使用。

运行 `pnpm evaluate:national` 会构建模拟版，运行材料、检索、Agent、练习及本地受控模型对照，并生成[评测结果](docs/national-evaluation.md)。首次运行浏览器测试前执行 `pnpm test:install`。各项验收、外部配置和人工核对条件见[国赛验收记录](docs/national-acceptance.md)。

部署后如需运行评审路线公网冒烟检查，在 PowerShell 设置 `PUBLIC_BASE_URL` 为网站地址后执行 `pnpm test:public-smoke`。网站入口带 Basic 验证时，同时设置 `PUBLIC_HTTP_USERNAME` 和 `PUBLIC_HTTP_PASSWORD`。检查会创建一个独立示例访客会话，按现有规则24小时后过期，检查首页、助手、练习路线及核心 API JSON 响应；它不重置已有账号或材料数据。公网检查计划在 12 月 26 日部署核对时执行。
