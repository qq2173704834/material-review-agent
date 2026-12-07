# 设计稿说明

在线画布（用户私有）：<https://claude.ai/artifact/4CcWVSXxcSaSQmhpUUvoKS>。所有数字、日期、题目均为示例数据；考试日期写作“[示例日期]”或“待公布”。

## 清单

| 源文件 | 画面 | 尺寸 | 对应需求 |
|---|---|---|---|
| `Main.dc.html` | 桌面首页 · 我的考试进度 | 1440 宽页面 | NAT-09.A1、NAT-14.A5 |
| `Mobile.dc.html` | 手机首页 · 底部导航（中间小鲸鱼按钮） | 390×844 | NAT-14.A6 |
| `Agent.dc.html` | 备考 Agent 规划时间线、安全护栏、快捷提问 | 1440 宽页面 | NAT-02、NAT-03、NAT-03.A2a |
| `ChatCards.dc.html` | 招牌二 · 对话里的可操作卡片（可点击） | 1440 宽页面 | NAT-22 |
| `Practice.dc.html` | 练习与批改（作答后状态） | 1440 宽页面 | NAT-04、NAT-05、NAT-17 |
| `PracticeMobile.dc.html` | 练习结果（手机） | 390×844 | NAT-05、NAT-06 |
| `Voyage.dc.html` | 招牌一 · 备考航线（可切换调整前后） | 1440 宽页面 | NAT-21 |
| `VoyageMobile.dc.html` | 备考航线手机竖版 | 390×844 | NAT-21.A4 |
| `Sentence.dc.html` | 招牌三 · 长难句拆解动画（可点击） | 1440 宽页面 | NAT-23 |
| `Review.dc.html` | 材料自查结果 · 印章式判定 | 1440 宽页面 | NAT-10.A3a |
| `Judges.dc.html` | 评审导览 · 评分项对照 | 1440 宽页面 | NAT-15 |
| `Mascot.dc.html` | 小鲸鱼表情集与设计令牌 | 1200×860 | NAT-14.A1、A4 |

## 设计令牌（摘自 Mascot.dc.html）

| 用途 | 颜色 |
|---|---|
| 品牌紫（主按钮、选中、练习） | `#6D4FD8`，深一级 `#4B32A8`，浅底 `#EEE9FF` |
| 暖橙强调（倒计时、紧急） | 填充 `#FF9A3C`；作文字用 `#B4570B`；浅底 `#FFF4EA` |
| 报名 | `#2F6FDE`，浅底 `#E6EEFC` |
| 考试 | `#C2417A`，浅底 `#FBE8F0` |
| 作业 | `#0E8A78`（文字 `#0B6E61`），浅底 `#E0F5F1` |
| 正文 / AI 卡底 | `#1F1B3A` |
| 次要文字 | `#5E5878` |
| 页面底色 / 边框 | `#F7F5FF` / `#E7E2FA` |

字体：正文 Noto Sans SC（项目已本地化为 “Study Sans”）；数字 Space Grotesk 等宽数字；长难句英文使用衬线体。标题 28/700，小标题 18/700，正文 15/400 行高 1.6，说明 13。动效仅用于 AI 流式生成、页面过渡、数字与进度变化，150—300ms，遵守减少动效设置。

小鲸鱼沿用 `src/components/assistant-mascot.tsx` 的原创形象，表情差异只改眼睛、嘴和小道具，路径见 `Mascot.dc.html`。

## 如何读源文件

`.dc.html` 是设计画布格式，不能直接在浏览器打开运行，但可以当作带精确样式的标记来读：

- 布局、颜色、字号、间距都写在元素的内联 `style` 中，可直接对照转换为 Tailwind 类或设计令牌。
- `{{name}}` 是占位，值来自文件末尾 `<script>` 中 `renderVals()` 返回的数据；`<sc-for list="{{items}}" as="item">` 表示循环，`<sc-if value="{{x}}">` 表示条件显示。
- 可点击稿（ChatCards、Voyage、Sentence）的交互逻辑写在 `renderVals()` 中，可作为组件状态设计的参考。
- 实现时使用项目现有技术栈（React、Tailwind、shadcn/ui），不要照搬设计稿的标记结构。

## 截图

用户可在画布中通过 Share › Export 导出每张设计稿的图片，放入本目录 `images/`，文件名与源文件对应（如 `Voyage.png`）。
