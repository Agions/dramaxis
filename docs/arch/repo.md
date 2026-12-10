# Monorepo 架构与双向隔离设计 (Monorepo Architecture)

soli-lume 采用 **双向 Monorepo (Dual-Workspace Monorepo)** 架构：

- **后端**：基于 Cargo Workspace 编排 11 个独立的 Rust Crates。
- **前端**：基于 pnpm Workspace 拆分为 4 个可复用 NPM Packages (`@soli-lume/*`)。

---

## 1. 仓库拓扑结构

```mermaid
graph TD
    subgraph RustWorkspace ["Cargo Workspace (src-tauri/crates/*)"]
        soli_lume_core["soli-lume-core (领域实体/错误/DI)"]
        soli_lume_agent["soli-lume-agent (StateGraph/Blackboard)"]
        soli_lume_script["soli-lume-script (11 LLM/Hook/Flywheel)"]
        soli_lume_voice["soli-lume-voice (Edge/OpenAI/SoVITS/Mimo)"]
        soli_lume_subtitle["soli-lume-subtitle (VAD/SRT/ASS)"]
        soli_lume_detect["soli-lume-detect (FFmpeg/Scene-RAG)"]
        soli_lume_intake["soli-lume-intake (媒体导入/编排计划)"]
        soli_lume_compose["soli-lume-compose (DualDrivenAligner/混流)"]
        soli_lume_export["soli-lume-export (剪映草稿/多平台母带)"]
        soli_lume_storage["soli-lume-storage (SQLite/.soli-lume/Keychain)"]
        soli_lume_update["soli-lume-update (自动更新)"]
    end

    subgraph TauriApp ["Tauri Host (src-tauri)"]
        Tauri["soli-lume (src-tauri)"]
    end

    subgraph PnpmWorkspace ["pnpm Workspace (packages/*)"]
        pkg_ipc["@soli-lume/ipc"]
        pkg_core["@soli-lume/core"]
        pkg_ui["@soli-lume/ui"]
        pkg_utils["@soli-lume/utils"]
    end

    subgraph WebApp ["React App (src/)"]
        App["soli-lume Studio (src/)"]
    end

    Tauri --> soli_lume_core
    Tauri --> soli_lume_agent
    Tauri --> soli_lume_compose
    Tauri --> soli_lume_export
    Tauri --> soli_lume_storage
    Tauri --> soli_lume_update

    soli_lume_agent --> soli_lume_detect
    soli_lume_agent --> soli_lume_script
    soli_lume_agent --> soli_lume_voice
    soli_lume_agent --> soli_lume_subtitle
    soli_lume_agent --> soli_lume_compose

    App --> pkg_ipc
    App --> pkg_core
    App --> pkg_ui
    App --> pkg_utils
```

---

## 2. 架构拆分收益与约束

### 1. 彻底杜绝循环依赖

- 核心领域实体全部集中在 `soli-lume-core::domain` 中，其他 10 个 Crate 单向依赖 `soli-lume-core`。
- `soli-lume-agent` 作为顶层智能编排层，单向调用 `detect`、`script`、`voice`、`subtitle`、`compose` 提供的底层原子算子，底层算子库绝不反向依赖 `soli-lume-agent`。
- 前端 `@soli-lume/ui` 纯粹承载通用表现组件，绝不反向依赖业务 Store 或具体路由视图。

### 2. 独立编译缓存与极速构建

- 修改前端 UI 组件不会触发 Rust 耗时重编译。
- 修改底层某单一 Crate（如 `soli-lume-export` 或 `soli-lume-script`），增量编译可在数秒内完成。
