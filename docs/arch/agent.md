# 多 Agent 协同中枢与状态图引擎 (Multi-Agent Engine)

soli-lume 的多智能体系统基于 **声明式动态状态图 (`StateGraph`)**、**全节点持久化检查点 (`Checkpointer`)**、**强类型版本化黑板总线 (`Blackboard`)** 与 **实时事件广播总线 (`agent://event`)** 构建，统一收口全流程编排（`soli-lume-compose` 降维为无状态领域算子），实现并发扇出、声明式 EDL 剪辑决策、局部拓扑失效重算 (`invalidate_subgraph`) 与全节点人机协同干预 (`HITL`)。

---

## 1. 状态图编排生命周期 (`StateGraph`)

以默认微短剧全流程模板 (`WorkflowProfile::StandardDrama`) 为例，引入 **声明式 EDL (`EdlArtifact`)** 将“剪辑决策”与“混音对齐”解耦，并支持可配置的多道 HITL 门禁：

```mermaid
stateDiagram-v2
    [*] --> director_plan: 启动工作流 (装载 Checkpointer 与私有凭证依赖)
    director_plan --> visual_analysis: 并行扇出 A (FFmpeg 场景检测 + Scene-RAG)
    director_plan --> dialogue_probe: 并行扇出 B (原片音轨 VAD 端点探测)

    visual_analysis --> screenwriter_draft: SyncBarrier 汇聚镜头预算与关键帧
    dialogue_probe --> screenwriter_draft: SyncBarrier 汇聚原声对白区间

    screenwriter_draft --> critic_review: 提交剧本版本 ScriptArtifact (v1/v2...)
    critic_review --> screenwriter_draft: 综合评分 < 85 且轮次 < 2 (局部失效重算)
    critic_review --> hitl_script_gate: 评分达标或达最大反思轮次

    hitl_script_gate --> voice_synthesis: [门禁 1] 批准定稿 / Patch 修正后继续
    voice_synthesis --> rough_cut_edl: 48kHz 配音合成 + 真实时长探针
    rough_cut_edl --> hitl_edl_gate: 生成声明式 EdlArtifact (Timeline IR)

    hitl_edl_gate --> timeline_compose: [门禁 2] 批准 / 前端 EdlPatch 微调后继续
    timeline_compose --> quality_gate: SoundEngineer 混音 + DualDrivenAligner 5轨装配
    quality_gate --> rough_cut_edl: 同步公差/节奏不达标 (局部回流重剪)
    quality_gate --> hitl_final_gate: [门禁 3] 签发 QualityReport 终审
    hitl_final_gate --> [*]: 确认定稿并更新 Project SSOT
```

---

## 2. 核心智能体角色与状态定义 (`crates/agent/src/types.rs`)

Rust 端定义了强类型的 6 大智能体角色、工作流模板与执行状态：

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum WorkflowProfile {
    #[default]
    StandardDrama,    // 完整微短剧 (9节点：多模态分析 + 编剧 + 反思闭环 + HITL + 配音 + 5轨对齐 + 终审)
    FastCommentary,   // 极速影视解说 (7节点：关键帧萃取 + 极速撰稿 + HITL + 配音 + 5轨对齐 + 终审)
    PureBrollMontage, // 纯画面高光混剪 (4节点：混剪统筹 + 高能切点分析 + 卡点混流 + 连贯度终验)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentRole {
    Director,
    VisualCritic,
    Screenwriter,
    VoiceArtist,
    SoundEngineer,
    QualityReviewer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentStatus {
    Idle,
    Thinking,
    Acting,
    AwaitingApproval,
    Completed,
    Failed,
}
```

---

## 3. 强类型版本化黑板总线 (`Blackboard`) 与无锁并发

各智能体摒弃弱类型字符串哈希表，统一通过 `Blackboard` (`crates/agent/src/blackboard.rs`) 读写强类型领域产物，并遵循**无锁快照读取 + 增量原子归约**原则：

- **视觉感知产物 (`VisualBriefArtifact`)**：记录视频总时长、场景切点列表、关键帧本地缓存路径及镜头级标注 `Vec<ShotAnnotation>`（含运动强度、冲突得分、情绪标签与单镜目标字数预算 `target_word_budget`）。
- **听觉感知产物 (`AudioBriefArtifact`)**：基于 `soli-lume-subtitle::vad` 提取的原片人声区间 `Vec<SpeechInterval>` 与声学能量峰值。
- **剧本版本链 (`Vec<ScriptArtifact>`)**：完整保留自反思与人工批注产生的 `v1, v2, v3...` 历史版本、使用的 Hook 公式、留存张力分项得分（`hook_score` / `pacing_score` / `conflict_score`）及质检修改建议，支持一键版本回滚 (`rollback_script_to_version`)。
- **配音与时间轴产物 (`VoiceArtifact` & `TimelineArtifact`)**：记录经过真实文件校验与 `ffprobe` 测长的配音文件路径，以及经 `DualDrivenAligner` 装配生成的 5 轨时间线摘要。
- **声明式剪辑决策产物 (`EdlArtifact`)**：由 `RoughCutEditor` 产出的 Timeline IR（含片段 `in/out`、变速、B-Roll 替换、转场指令），作为人工审核、前端拖拽微调与底层渲染之间的统一中间层。
- **四重门禁终审报告 (`QualityReportArtifact`)**：汇总黄金 3 秒 Hook 评分、毫秒级声画同步公差 (`sync_tolerance_ms`)、叙事节奏匹配度与内容合规校验结果。

---

## 4. 全节点 Checkpointer 与人机协同干预 (HITL)

1. **全节点快照持久化**：每个 DAG 节点执行前/后自动将 `Blackboard` 与 `DagSnapshot` 落盘至 `soli-lume-storage` (`agent_checkpoints` 表，支持 `parent_checkpoint_id` 树状分叉)。
2. **协作式安全中断**：`DagOrchestrator` 绑定 `CancellationToken`，支持任意时刻安全暂停/取消当前外部 I/O 节点而不污染黑板。
3. **双模结果修正与局部重算**：支持前端结构化 `Patch`（`EdlOp` / `ScriptPatch`）与自然语言靶向指令，经 `invalidate_subgraph` 仅重算受影响的下游节点。
4. **Time-Travel 任意节点回退**：支持从任意历史 Checkpoint 分叉恢复 `Blackboard` 与 `Project` SSOT，并通过 `project://sync` 增量同步至前端工作台。
