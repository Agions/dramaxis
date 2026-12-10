# 实时事件监听矩阵 (Event Matrix)

在复杂长任务执行过程中（如音视频硬件压制、多智能体状态图推演、在线差分下载），soli-lume 的 Rust 后端通过 Tauri Event 通道向前端 Webview 广播低延迟、强类型的实时流式事件。

---

## 1. 核心事件通道矩阵

| 事件通道 (Event) | 载荷类型 (Payload) | 触发时机 | 前端响应与建议 |
| :--- | :--- | :--- | :--- |
| **`agent://event`** | `AgentEventPayload` | 智能体步骤开始/完成、DAG 拓扑推进、留存打分完成、HITL 断点触发与反思回退 | 驱动 `useAgentWorkflow` 状态机、机架指示灯与断点决策弹窗 |
| **`updater:event`** | `UpdateState \| UpdateInfo \| UpdateProgress \| string` | 发现新版本、分片下载字节推进、SHA-256 校验完毕 | 触发 `useUpdate()` 刷新 `useUpdateStore` 下载进度与状态 |
| **`batch://job_updated`** | `BatchJob` | 后台批处理任务状态变更与进度更新 | 刷新批量任务队列状态 |
| **`script:token`** | `{ token: string; done?: boolean }` | 流式剧本生成增量 token 推送 | 实时追加渲染生成中的剧本片段 |
| **`app:locale_changed`** | `{ locale: string }` | 应用语言环境切换 | 同步前端语言包 |

> [!NOTE]
> 高频流式进度（`export_render_video` 的 `RenderProgressPayload`、`export_batch_fission` 的 `FissionProgressPayload` 与 `toolchain_download` 的 `ToolchainProgressEvent`）已统一升级为 Tauri v2 `Channel<T>` 定向流通道，不再通过全局 Event 广播。

---

## 2. `AgentEventPayload` 变体定义

```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", content = "data")]
pub enum AgentEventPayload {
    /// 步骤启动
    StepStarted { step: usize, role: AgentRole, name: String },
    /// 步骤圆满完成
    StepCompleted { step: usize, role: AgentRole, summary: String },
    /// 质量门禁完成 4-Gate 综合测评
    QualityGateEvaluated(QualityReport),
    /// 触发人机协同断点 (HITL) 挂起等待决策
    BreakpointRequired(BreakpointRequest),
    /// 断点已被创作者指令响应恢复
    BreakpointResolved { action: String },
    /// DAG 全图调度进度与节点状态集
    DagProgress { snapshot: DagSnapshot },
    /// 评分未达标触发局部反思回路重新生成
    CritiqueLoopTriggered { current_round: u32, max_rounds: u32, reason: String },
    /// 全流程闭环完成
    WorkflowCompleted { total_duration_ms: u64, blackboard: Blackboard },
    /// 异常中断
    Error { step: usize, role: AgentRole, error: String },
}
```

---

## 3. 前端监听与清理范例 (`useTauriEvent`)

前端通过 `src/hooks/event.ts` 提供的通用 `useTauriEvent` Hook 进行安全监听，并在组件卸载时自动注销句柄，防止内存泄露：

```typescript
import type { AgentEventPayload } from "@soli-lume/ipc";
import { useTauriEvent } from "@hooks/event";

export function useAgentEventListener(onEvent: (payload: AgentEventPayload) => void) {
  useTauriEvent<AgentEventPayload>("agent://event", (event) => {
    onEvent(event.payload);
  });
}
```
