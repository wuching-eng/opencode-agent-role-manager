# 工作流恢复功能测试演示

## 测试概述

本目录包含工作流断点续传功能的完整测试演示。

## 测试结果

### 集成测试（4/4 通过 ✅）

| 测试用例 | 描述 | 结果 |
|----------|------|------|
| 检测中断工作流 | 工作流执行到 step2 被中断，检测为可恢复 | ✅ 通过 |
| 恢复工作流 | 重置中断节点，更新恢复时间/次数，验证执行顺序 | ✅ 通过 |
| 不恢复已完成工作流 | 已完成工作流返回不可恢复 | ✅ 通过 |
| 恢复失败工作流 | 失败状态的工作流允许恢复重试 | ✅ 通过 |

### 单元测试（14/14 通过 ✅）

| 测试文件 | 测试数 | 结果 |
|----------|--------|------|
| `tests/unit/ui/tui-reporter.test.ts` | 8 | ✅ 全部通过 |
| `tests/unit/workflow/resume.test.ts` | 6 | ✅ 全部通过 |

## 恢复流程演示

### 场景：小说解析工作流中断后恢复

```
工作流：novel-parser-batch
节点：
  1. preprocessor - 预处理小说文件
  2. chapter-parser - 解析章节
  3. volume-integrator - 整合卷信息
  4. global-fusion - 全局融合
```

#### 中断场景

```
执行到第 2 个节点 (chapter-parser) 时，系统意外关机
状态文件保存：
  - preprocessor: completed ✅
  - chapter-parser: running 🔄 (被中断)
  - volume-integrator: pending ⏳
  - global-fusion: pending ⏳
```

#### 恢复步骤

**1. 检测可恢复工作流**

```typescript
const check = await workflowPersistence.canResume('instance-123');
// 返回：
// {
//   canResume: true,
//   state: { ...保存的状态... }
// }
```

**2. 执行恢复**

```typescript
// resume_workflow 工具内部逻辑：
const state = await persistence.load('instance-123');
state.status = 'running';
state.resumedAt = new Date().toISOString();
state.resumeCount = (state.resumeCount || 0) + 1;

// 重置 running 节点为 pending
const runningNode = state.nodeStatuses.find(ns => ns.status === 'running');
if (runningNode) {
  runningNode.status = 'pending';
  runningNode.startedAt = null;
}

await persistence.save(state);
```

**3. 重新执行工作流**

```typescript
await workflowExecutor.executeWorkflow(workflow, 'instance-123');
```

**执行过程：**
```
开始执行...
  step1 (preprocessor): 状态 = completed → 自动跳过 ✅
  step2 (chapter-parser): 状态 = pending → 执行 🔄
  step3 (volume-integrator): 状态 = pending → 执行 🔄
  step4 (global-fusion): 状态 = pending → 执行 🔄
执行完成！
```

## 测试文件

### 工作流定义
- `.opencode/workflows/test-resume-workflow.json` - 3步骤测试工作流
- `.opencode/workflows/test-ui-persistence.json` - UI测试工作流

### 模拟状态文件
- `.opencode/workflow-state/test-resume-001.json` - 模拟中断状态

### 测试代码
- `tests/integration/resume-integration.test.ts` - 集成测试
- `tests/unit/ui/tui-reporter.test.ts` - TUI修复测试
- `tests/unit/workflow/resume.test.ts` - 恢复逻辑测试

## 运行测试

```bash
# 运行所有恢复相关测试
cd .opencode/plugins/agent-role-manager/tests
npx vitest run integration/resume-integration.test.ts

# 运行单元测试
npx vitest run unit/ui/tui-reporter.test.ts
npx vitest run unit/workflow/resume.test.ts
```

## 关键改进

### 1. Heartbeat 自动保存
- 每 30 秒自动保存工作流状态
- 防止意外关机导致进度丢失

### 2. TUI Toast 修复
- 修复了参数格式（从嵌套 body 改为平铺参数）
- 启动时检测 TUI 可用性
- 每个节点完成都显示进度

### 3. 智能恢复
- 自动检测可恢复工作流
- 已完成节点自动跳过
- 支持失败状态重试

## 日志输出示例

```
[DEBUG] [workflow-executor] Heartbeat save { instanceId: 'xxx' }
[INFO]  [workflow-executor] Node step1-setup completed, skipping (already completed)
[INFO]  [workflow-executor] Executing node: step2-process
[INFO]  [workflow-executor] Heartbeat started { instanceId: 'xxx', intervalSec: 30 }
```
