<!-- markdownlint-disable MD060 MD040 MD041 MD047 -->

<div align="center">

<img src="docs/public/branding/hlogo.svg" width="680" alt="soli-lume 剧枢 电影级多智能体影视叙事与智能解说平台" style="border-radius: 16px; box-shadow: 0 0 32px rgba(245,200,66,0.2);" />

# 🎬 soli-lume (剧枢)

> **电影级多智能体影视叙事与智能解说创作平台 · 原生桌面体验 · 6 大智能体编导群 · 4 步工坊向导 · 5 轨毫秒级剪辑 · 剪映/CapCut 草稿深度互通 · 8 大平台合规母带分发**

[![Version](https://img.shields.io/badge/Version-v1.3.0-F5C842?style=flat-square&logo=git&logoColor=1A1A20)](https://github.com/Agions/soli-lume/releases)
[![Tauri](https://img.shields.io/badge/Tauri-v2.0-7C3AED?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-1.85%2B-F97316?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React](https://img.shields.io/badge/React-19.0-06B6D4?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square&logo=open-source-initiative&logoColor=white)](LICENSE)
[![Multi-Agent](https://img.shields.io/badge/Multi--Agent-6%20Specialists-D97706?style=flat-square&logo=openai)](https://github.com/Agions/soli-lume)
[![LLM](https://img.shields.io/badge/LLM-11%20Providers-F5C842?style=flat-square&logo=openai&logoColor=1A1A20)](https://github.com/Agions/soli-lume)
[![TTS](https://img.shields.io/badge/TTS-Zero--shot%20Clone-22C55E?style=flat-square&logo=microphone)](https://github.com/Agions/soli-lume)
[![Export](https://img.shields.io/badge/Export-CapCut%20Draft-EC4899?style=flat-square&logo=video)](https://github.com/Agions/soli-lume)

</div>

> 📢 **声明**：本项目以 MIT 协议开源，唯一渠道为 [GitHub 仓库](https://github.com/Agions/soli-lume) 与 [Releases](https://github.com/Agions/soli-lume/releases)；任何第三方付费版本均与本项目无关。

---

## 🎬 核心定位与设计理念

**soli-lume（剧枢）** 是一款基于 **Rust Native 多智能体架构 (`StateGraph` + `Blackboard`) + Tauri 2 + React 19** 深度研发的电影级桌面端 AI 视频叙事与智能解说创作平台。

专为微短剧二次创作、影视解说、高光混剪及故事化自媒体创作者打造。通过 **三栏一体化专业集成工作台 (Integrated Cinema Studio)**、**4 大沉浸式创作工坊** 与 **6 大多智能体团队协作体系 (Multi-Agent Team)**，一键完成素材多模态抽帧、黄金 3 秒 Hook 构思、第一人称高潮独白撰写、多引擎语音合成、5 轨毫秒级声画对齐、剪映工程草稿（`.draft`）原生交付与多平台标准母带压制。

---

## 🖥️ 核心工坊界面概览 (Studio Interface Preview)

<div align="center">

| 工坊 1: 控制台仪表盘 (Home Dashboard) | 工坊 2: 项目与资产中心 (Asset Hub) |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/public/branding/home.jpg" width="460" alt="soli-lume 控制台仪表盘" style="border-radius: 8px; border: 1px solid #27272A;" /> | <img src="docs/public/branding/asset.jpg" width="460" alt="soli-lume 项目与资产中心" style="border-radius: 8px; border: 1px solid #27272A;" /> |

| 工坊 3: 剧本研磨工坊 (Script Studio) | 工坊 4: 三栏创作工作台 (Cinema Studio) |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/public/branding/script.jpg" width="460" alt="soli-lume 剧本研磨工坊" style="border-radius: 8px; border: 1px solid #27272A;" /> | <img src="docs/public/branding/work.jpg" width="460" alt="soli-lume 三栏创作工作台" style="border-radius: 8px; border: 1px solid #27272A;" /> |

</div>

---

## ✨ 原生桌面体验与工作台升级 (Native Studio Experience)

- **零白屏冷启动与无边框原生壳**：静态 `Splash` 启动窗预热 + Rust 异步非阻塞初始化（`app_ready` 握手切换）+ 全无边框窗口（macOS 自绘垂直居中交通灯 / Windows & Linux 原生控件）+ 中文 macOS 顶部菜单栏（支持 `⌘N`、`⌘O`、`⌘S`、`⌘E`、`⌘K`、`⌘1~3`、`⌘,` 联动）。
- **60fps 渲染解耦与背压流控**：`PlaybackClockBus` 高频播放时钟脱离 React 渲染树、三栏拖拽缩放采用 `rAF` + CSS 变量零重渲染、`createThrottledIpcChannel` 32ms 流式事件合并防卡顿。
- **专业化工作台与全站双语**：
  - **工作台 (`/`)**：Bento 双栏布局，置顶「最近创作工程」并支持防误触二次确认删除。
  - **Agent 创作 (`/prod`)**：支持工程名原地点击重命名、导入多集自动进入聚合编排视图、全链路真实错误透传（零 Mock 假数据兜底）。
  - **项目与资产中心 (`/assets`)** & **设置中心 (`/settings`)**：Master-Detail 左右分栏，设置页支持脏状态检测与 `⌘S` 快捷保存。
  - **全站实时中英双语 (`中 | EN`)**：顶栏分段胶囊一键切换简体中文与英文界面。

---

## 🎭 Rust Native 多智能体协作架构 (Multi-Agent Team)

```mermaid
graph TD
    User["创作者 (Human-in-the-Loop)"] -->|导入素材 + 风格偏好| Director["🎬 总控导演 Agent (DirectorAgent)"]

    subgraph MultiAgentTeam ["soli-lume-agent 状态图协同工作群 (StateGraph + Blackboard)"]
        Director -->|并行扇出: 视觉抽样| VisualCritic["👁️ 视觉分析师 (VisualCriticAgent)"]
        Director -->|并行扇出: 声学探测| SoundProbe["🎧 原声 VAD 探测 (SoundEngineerAgent)"]
        VisualCritic -->|SyncBarrier 汇聚镜头预算与关键帧| Screenwriter["✍️ 金牌编剧 (ScreenwriterAgent)"]
        SoundProbe -->|SyncBarrier 汇聚原声节奏| Screenwriter

        Screenwriter -->|提交剧本草稿 v1/v2| QC_Script["🔍 剧本质检 (QualityReviewerAgent)"]
        QC_Script -->|评分 < 85 触发局部失效重算| Screenwriter
        QC_Script -->|评分达标 / HITL 人工确认| VoiceArtist["🎙️ 声乐调音师 (VoiceArtistAgent)"]

        VoiceArtist -->|48kHz 配音合成 + 真实时长探针| SoundEngineer["🎛️ 混音剪辑师 (SoundEngineerAgent)"]
        SoundEngineer -->|DualDrivenAligner 声画对齐 + 5轨装配| QC_Final["🛡️ 终审守门员 (QualityReviewerAgent)"]

        QC_Final -->|4-Gate 终审报告| Director
    end

    Director -->|断点审核 / 最终产物交付| User
    Director -->|原生导出| CapCut[".draft 剪映工程草稿 & 多平台标准母带"]
```

| 智能体角色 | 专业职责与底层算子底座 |
| :--- | :--- |
| **🎬 总控导演 (`Director`)** | 全局意图解析、工作流模板（`StandardDrama` / `FastCommentary` / `PureBrollMontage`）调度、`StyleProfile` 解构与人机协同断点 (`HITL`) 管理 |
| **👁️ 视觉分析师 (`VisualCritic`)** | `FFmpeg` 场景硬切检测、多模态关键帧抽取、`SceneRagEngine` 冲突度打分与镜头级字数预算分配 |
| **✍️ 金牌编剧 (`Screenwriter`)** | 多模态看图撰稿、4 大黄金 3 秒 `HookFormula` 应用、按镜头字数预算撰写第一人称独白，支持多版本演进与回滚 |
| **🎙️ 声乐调音师 (`VoiceArtist`)** | 对接 `Edge-TTS` / `OpenAI-TTS` / `GPT-SoVITS` / `MiniMax`，支持 SSML 语速控制与真实音频时长探针校验 |
| **🎛️ 混音剪辑师 (`SoundEngineer`)** | `silencedetect` VAD 语音端点检测、`DualDrivenAligner` 语义+情绪双驱动声画对齐、5 轨磁性装配与 BGM 侧链闪避 |
| **🔍 质量守门员 (`QualityReviewer`)** | `ScriptFlywheelEngine` 留存张力客观评估 + `LLM-as-a-Judge` 主观裁判双擎评审，以及成片 4-Gate（Hook/同步公差/节奏/合规）终审 |

---

## 🏭 四大核心创作工坊工作流 (Stage-Gate Workshops)

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                      soli-lume (剧枢) 全链路创作工坊                           │
├───────────────────┬───────────────────┬───────────────────┬─────────────────┤
│ 1. 素材拆条工坊    │ 2. 剧本研磨工坊    │ 3. 剪辑合成工作台  │ 4. 母带交付中心 │
│   (Asset Hub)     │  (Script Studio)  │    (Workspace)    │  (Export Hub)   │
│ · 场景/镜头拆解   │ · 🪝 黄金3秒 Hook  │ · 📝 剧本/以文剪片│ · 剪映草稿直出   │
│ · 关键帧情感打标  │ · 📖 版本演进对比  │ · 🎬 5轨多轨时间轴│ · 发布合规体检  │
│ · Scene-RAG 检索  │ · 📈 留存张力波形  │ · 声画智能微变速  │ · 8大平台母带   │
└───────────────────┴───────────────────┴───────────────────┴─────────────────┘
```

### 🌐 8 大主流平台标准视听母带预设

内置面向国内与出海主流平台的标准化画幅、码率与侧链混流预设：
- 🇨🇳 **抖音 (Douyin)**：`1080x1920` (9:16) / 8000k 码率 / 9:16 高斯模糊环境底衬 / 智能人声闪避
- 🇨🇳 **快手 (Kuaishou)**：`1080x1920` (9:16) / 6000k 码率
- 🇨🇳 **小红书 (RED)**：`1080x1440` (3:4) 黄金比例画幅
- 🇨🇳 **微信视频号 (Channels)**：`1080x1920` (9:16) 自适应压制
- 🇨🇳 **哔哩哔哩 (Bilibili)**：`1920x1080` (16:9) 高码率横屏深度解说
- 🌏 **TikTok**：`1080x1920` (9:16) 高清出海规格
- 🌏 **YouTube & YouTube Shorts**：支持 60s 竖屏 Shorts（含时长合规校验）与 16:9 横屏长视频母带

---

## 🏛️ 项目结构与模块划分

```text
soli-lume/
├── src/                  # React 19 + TypeScript 5.8 三栏专业工作台
├── packages/             # 前端 Monorepo 模块 (@soli-lume/ipc, @soli-lume/core, @soli-lume/ui, @soli-lume/utils)
├── public/               # 运行时静态资产与 favicon（文档品牌图位于 docs/public/branding/）
├── src-tauri/            # Tauri 2.0 桌面端入口 (Cargo Workspace 根工作区)
│   ├── src/              # Tauri IPC 命令注册、中文原生菜单 (menu.rs) 与薄分发层
│   └── crates/           # 9 个独立 Rust 业务微模块
│       ├── agent         # Rust Native 多智能体状态图与版本化黑板引擎 (StateGraph / Blackboard)
│       ├── core          # 核心基础设施 (AppContext / SoliLumeError / 领域实体 domain.rs)
│       ├── detect        # FFmpeg 智能探针 / 代理波形 / 场景切片 / Scene-RAG / 声画对齐
│       ├── script        # 11 大主流 LLM 客户端 / 黄金 3 秒 Hook 公式 / 留存张力飞轮
│       ├── voice         # Edge-TTS / OpenAI-TTS / GPT-SoVITS / MiniMax 语音合成
│       ├── subtitle      # FFmpeg silencedetect VAD 语音端点检测与 SRT/VTT/ASS 字幕生成
│       ├── export        # 剪映草稿 (.draft) / FCPXML / 多平台标准母带压制与策略规划
│       ├── storage       # 本地 SQLite / .soli-lume 工程包持久化与 Keychain 凭证隔离
│       └── update        # 跨平台自动更新引擎
└── docs/                 # VitePress 架构与开发文档中心
```

---

## 🛠️ 本地极速开发

```bash
# 1. 克隆代码仓库
git clone https://github.com/Agions/soli-lume.git
cd soli-lume

# 2. 安装前端依赖
pnpm install

# 3. 启动桌面端开发环境
pnpm tauri dev

# 4. 运行全套自动化测试
cargo test --manifest-path src-tauri/Cargo.toml --all
pnpm test
```

> **💡 macOS 安装提示**：若打开下载的安装包时提示 `“已损坏，无法打开”`，系 macOS Gatekeeper 安全机制对未签名文件的隔离标记，请在终端执行：
> `sudo xattr -rd com.apple.quarantine /Applications/soli-lume.app` 即可正常启动。

---

## ⚠️ 注意事项与使用须知

- 🌟 **100% 开源免费**：本项目为遵循 MIT 协议的完全开源项目，客户端下载、全部核心功能与创作工具链路**无需支付任何软件授权或订阅费用**，绝无任何隐藏商业收费或强制付费门槛。
- 🔑 **API Key 自行配置 (BYOK)**：本项目采用本地优先与端侧隐私保护架构，客户端不内置且不代售任何第三方大模型 Token 或 API 额度。创作过程所需调用的云端 LLM 大语言模型（通义千问、DeepSeek、OpenAI、Claude、Gemini 等）及商业人声语音引擎需要您**自行前往各服务商官网申请并配置专属 API Key**。所有 Key 均保存在本地系统级安全凭证库，绝不上传至任何第三方服务器。
  > **💡 零成本体验提示**：若暂无商业大模型 API Key，可直接选用内置的 **Edge-TTS 广播级语音引擎** 与 **本地 Ollama / LMStudio 离线大模型**，无需配置任何 Key 即可实现全程 0 成本剪辑创作。
- 💼 **定制开发与需求合作**：如有微短剧商业剧组定制、私有化工作流适配、多智能体深度编排等专属功能定制需求，欢迎随时通过邮箱联系沟通：
  - 📧 **联系邮箱**：[`agions@qq.com`](mailto:agions@qq.com)

---

## 📜 许可证

基于 **[MIT License](LICENSE)** 许可协议开源。

© 2026 Agions · Powered by Tauri 2, Rust & React 19
