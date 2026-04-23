# 工作流进度UI修复与持久化恢复设计文档

> **日期**: 2026-04-22
> **主题**: 修复TUI Toast进度显示 + 实现工作流断点续传

---

## 问题分析

### 问题1: TUI Toast 不显示

**根本原因**: `TUIProgressReporter` 调用 `client.tui.showToast()` 时使用了错误的参数格式。

当前代码使用工具调用格式：
```typescript
await this.client.tui.showToast({
    body: {
        message,
        variant,
        duration
    }
});
```

但 SDK 的 `showToast` 方法签名要求参数直接平铺（不是 `body` 嵌套）：
```typescript
showToast(parameters?: {
    title?: string;
    message?: string;
    variant?: "info" | "success" | "warning" | "error";
    duration?: number;
}): ...
```

所有 Toast 调用因格式错误被静默忽略（`catch {}` 吞掉了异常）。

### 问题2: 工作流无法断点续传

**当前状态**:
- `WorkflowPersistence` 保存 `WorkflowState` 到 JSON 文件
- 但恢复时只能列出 `active` 工作流，没有完整的恢复执行逻辑
- 长时间任务（如百万字小说解析）运行中关机后，所有进度丢失

---

## 设计方案

### 组件A: TUI Toast 修复与增强

#### A.1 参数格式修复
- 去掉 `body` 包装，直接使用 `{ message, variant, duration }` 格式

#### A.2 启动时 TUI 可用性检测
- 在插件初始化时检测 `client.tui?.showToast` 是否存在
- 如果不可用，降级到仅使用 `LogProgressReporter`
- 记录检测结果到日志

#### A.3 增加 Toast 触发点
当前只在 25% 里程碑显示，修改为：
- **每个节点完成时**都显示 Toast（增加节点级进度感知）
- **工作流开始/完成/失败**时显示醒目的 Toast
- **Batch 工作流**每完成一个 batch 显示 Toast（当前每5个才显示，改为每个都显示但前几个频率稍低）
- **循环重试**时显示 Toast，让用户知道正在重试

#### A.4 增加 title 字段
- 为所有 Toast 增加 `title` 字段，使 Toast 在 UI 中更醒目
- 标题格式: `[工作流名称]` / `[Agent名称]` 等

### 组件B: 工作流持久化恢复增强

#### B.1 扩展 WorkflowState 保存内容
在 `WorkflowState` 中增加/确保保存：
- `nodeStatuses[].output` — 已完成节点的输出（上下文）
- `context._loopIterations` — 循环迭代计数
- `context` — 完整的上下文对象

当前已经保存了这些内容，但需要确保恢复时能正确使用。

#### B.2 恢复策略
1. **检测可恢复工作流**: `listActive()` 列出所有 `running`/`paused` 状态的工作流
2. **加载状态**: `load(instanceId)` 读取 `WorkflowState`
3. **重建执行上下文**: 将已完成的节点输出注入到工作流上下文
4. **跳过已完成节点**: `executeNode()` 已检查 `nodeStatus.status === 'completed'`，会自动跳过
5. **从 pending/failed 节点继续**: 找到第一个非 completed 节点，从那里开始执行

#### B.3 resume-workflow 工具增强
- 修复 `ResumeWorkflowTool` 以正确调用 `workflowExecutor.executeWorkflow()`
- 确保恢复时传入已保存的上下文
- 恢复后报告进度到 UI

#### B.4 自动保存策略
- 当前在每个节点开始/完成时都保存
- **增加**: 每 30 秒定时保存一次（应对意外关机）
- **增加**: Agent 完成事件触发保存

---

## 修改文件清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/ui/tui-reporter.ts` | **修改** | 修复参数格式、增加title、增加触发点 |
| `src/ui/log-reporter.ts` | **修改** | 增强日志输出，与TUI互补 |
| `src/ui/progress-reporter.ts` | **修改** | 增加title到接口 |
| `src/ui/index.ts` | **修改** | 导出新的类型 |
| `index.ts` | **修改** | 启动时检测TUI可用性 |
| `src/workflow/workflow-executor.ts` | **修改** | 增强恢复逻辑、自动保存 |
| `src/workflow/workflow-persistence.ts` | **修改** | 增加定时保存、增强恢复 |
| `src/tools/implementations/resume-workflow.tool.ts` | **修改** | 完善恢复工具 |
| `src/types.ts` | **修改** | 增强 WorkflowState 类型 |
| `tests/unit/ui/tui-reporter.test.ts` | **新建** | TUI Reporter 测试 |
| `tests/unit/workflow/resume.test.ts` | **新建** | 恢复逻辑测试 |

---

## 数据流

### 正常执行流程（增强后）
```
User → run_workflow tool → WorkflowExecutor.executeWorkflow()
    → initializeState / load existing state
    → for each node:
        → save(state)                    [自动保存]
        → progressReporter.reportWorkflowProgress()  [TUI Toast + Log]
        → AgentOrchestrator.spawnAgent() + waitForCompletion()
        → save(state)                    [节点完成保存]
        → progressReporter.reportAgentStatus()       [TUI Toast + Log]
    → save(state) + archive            [工作流完成]
```

### 恢复执行流程
```
User → resume_workflow tool → WorkflowPersistence.load(instanceId)
    → WorkflowExecutor.executeWorkflow(state)
    → for each node:
        → if status === 'completed': skip (自动跳过)
        → else: executeNode()          [从断点继续]
    → save(state) + archive            [工作流完成]
```

---

## 错误处理

1. **TUI 不可用**: 降级到 LogReporter，不影响功能
2. **恢复状态损坏**: 检测 JSON 有效性，无效时标记为 failed
3. **节点输出过大**: 截断保存，恢复时标记为 "truncated"
4. **并发恢复**: 同一工作流不允许并发恢复（通过状态文件锁或检查）

---

## 验收标准

- [ ] 运行工作流时，OpenCode TUI 中显示 Toast 进度通知（带标题）
- [ ] 每个节点完成时都显示 Toast
- [ ] 长时间任务关机后，重新运行 resume-workflow 能从断点继续
- [ ] 恢复后，已完成的节点自动跳过，不重复执行
- [ ] 所有修改都有单元测试覆盖
