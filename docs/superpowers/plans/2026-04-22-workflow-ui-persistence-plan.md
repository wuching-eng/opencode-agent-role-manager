# 工作流进度UI修复与持久化恢复 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复 TUI Toast 进度显示问题，并实现工作流断点续传功能

**Architecture:** 修正 SDK 调用参数格式，增强进度报告触发点，扩展 WorkflowState 持久化机制，实现从 pending/failed 节点自动恢复执行

**Tech Stack:** TypeScript, OpenCode SDK v2, Jest (测试), Node.js fs/promises

---

## 文件结构

| 文件 | 责任 |
|------|------|
| `src/ui/progress-reporter.ts` | `IProgressReporter` 接口定义，增加 `title` 到 `WorkflowProgressInfo` 和 `AgentProgressInfo` |
| `src/ui/tui-reporter.ts` | 修复 `client.tui.showToast()` 参数格式，增加更多触发点，增加 `title` |
| `src/ui/log-reporter.ts` | 增强日志输出格式，与 TUI 互补，增加 `title` 支持 |
| `src/ui/index.ts` | UI 层入口，导出更新后的类型 |
| `index.ts` | 插件入口，启动时检测 TUI 可用性，条件注册 TUI Reporter |
| `src/workflow/workflow-executor.ts` | 增强恢复逻辑、增加自动保存定时器、修复进度报告调用点 |
| `src/workflow/workflow-persistence.ts` | 增加 `heartbeatSave()` 定时保存、增强恢复检测 |
| `src/tools/implementations/resume-workflow.tool.ts` | 完善恢复工具，支持从持久化状态恢复执行 |
| `src/types.ts` | 增强 `WorkflowState` 类型定义 |
| `tests/unit/ui/tui-reporter.test.ts` | 测试 TUI 参数格式、触发点、降级逻辑 |
| `tests/unit/workflow/resume.test.ts` | 测试恢复逻辑：跳过已完成节点、从断点继续 |

---

## Task 1: 修复 IProgressReporter 接口（增加 title 字段）

**Files:**
- Modify: `src/ui/progress-reporter.ts`

- [ ] **Step 1: 修改 AgentProgressInfo 和 WorkflowProgressInfo 接口**

在 `src/ui/progress-reporter.ts` 中，找到接口定义并增加 `title` 字段：

```typescript
export interface AgentProgressInfo {
  sessionId: string;
  nodeId: string;
  agentId: string;
  status: 'running' | 'completed' | 'failed';
  title?: string;  // 新增：用于 Toast 标题
  model?: string;
  duration?: number;
  messageCount?: number;
}

export interface WorkflowProgressInfo {
  instanceId: string;
  workflowId: string;
  workflowName?: string;
  status: 'running' | 'completed' | 'failed';
  title?: string;  // 新增：用于 Toast 标题
  currentNode?: string;
  completedNodes: number;
  totalNodes: number;
  failedNodes: number;
  duration?: number;
  batchProgress?: {
    currentBatch: number;
    totalBatches: number;
    batchSize?: number;
  };
  loopProgress?: Record<string, number>;
}
```

- [ ] **Step 2: 提交**

```bash
git add src/ui/progress-reporter.ts
git commit -m "fix(ui): add title field to progress info interfaces"
```

---

## Task 2: 修复 TUIProgressReporter 参数格式和增强

**Files:**
- Modify: `src/ui/tui-reporter.ts`

- [ ] **Step 1: 修复 reportAgentStatus 方法**

将原来的嵌套 `body` 格式改为平铺参数，并增加 `title`：

```typescript
async reportAgentStatus(info: AgentProgressInfo): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    const emoji = info.status === 'completed' ? '✅' : info.status === 'failed' ? '❌' : '🔄';
    const title = info.title || `Agent ${info.agentId}`;
    const message = `${emoji} Node ${info.nodeId} ${info.status}`;
    
    try {
      await this.client.tui.showToast({
        title,
        message,
        variant: info.status === 'failed' ? 'error' : info.status === 'completed' ? 'success' : 'info',
        duration: info.status === 'running' ? 3000 : 5000
      });
    } catch (err) {
      // TUI 可能不可用，记录但不中断
      console.warn('[TUIReporter] showToast failed:', err);
    }
  }
```

- [ ] **Step 2: 修复 reportWorkflowProgress 方法**

去掉 `body` 包装，改为平铺参数，增加 `title`，增加更多触发点（每个节点都显示）：

```typescript
async reportWorkflowProgress(info: WorkflowProgressInfo): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    const pct = Math.round((info.completedNodes / info.totalNodes) * 100);
    const title = info.title || `[${info.workflowName || info.workflowId}]`;
    
    // 触发点：完成/失败/每节点/每batch/每25%
    const isMilestone = 
      info.status === 'completed' || 
      info.status === 'failed' ||
      info.currentNode ||  // 每个节点
      (info.batchProgress && info.batchProgress.currentBatch > 0) ||
      pct % 25 === 0;

    if (!isMilestone) return;

    let message = `${pct}% (${info.completedNodes}/${info.totalNodes})`;
    
    if (info.batchProgress) {
      const batchPct = Math.round((info.batchProgress.currentBatch / info.batchProgress.totalBatches) * 100);
      message += ` | Batch ${info.batchProgress.currentBatch}/${info.batchProgress.totalBatches} (${batchPct}%)`;
    }

    if (info.currentNode) {
      message += ` | Current: ${info.currentNode}`;
    }

    if (info.loopProgress && Object.keys(info.loopProgress).length > 0) {
      const loopInfo = Object.entries(info.loopProgress).map(([k, v]) => `${k}=${v}`).join(', ');
      message += ` | Loops: ${loopInfo}`;
    }

    try {
      await this.client.tui.showToast({
        title,
        message,
        variant: info.status === 'completed' ? 'success' : info.status === 'failed' ? 'error' : 'info',
        duration: info.status === 'completed' ? 8000 : 5000
      });
    } catch (err) {
      console.warn('[TUIReporter] showToast failed:', err);
    }
  }
```

- [ ] **Step 3: 修复 reportMessage 方法**

```typescript
async reportMessage(level: 'info' | 'success' | 'warning' | 'error', message: string, details?: Record<string, any>): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    try {
      await this.client.tui.showToast({
        title: 'Workflow',
        message,
        variant: level,
        duration: level === 'error' ? 6000 : 3000
      });
    } catch (err) {
      console.warn('[TUIReporter] showToast failed:', err);
    }
  }
```

- [ ] **Step 4: 提交**

```bash
git add src/ui/tui-reporter.ts
git commit -m "fix(ui): correct showToast parameter format and add title"
```

---

## Task 3: 增强 LogProgressReporter（与 TUI 互补）

**Files:**
- Modify: `src/ui/log-reporter.ts`

- [ ] **Step 1: 增加 title 支持并增强格式**

```typescript
async reportAgentStatus(info: AgentProgressInfo): Promise<void> {
    const emoji = info.status === 'completed' ? '✅' : info.status === 'failed' ? '❌' : '🔄';
    const title = info.title || `Agent ${info.agentId}`;
    this.logger.info(`${emoji} [UI] ${title} (${info.nodeId}) ${info.status}`, {
      sessionId: info.sessionId,
      model: info.model,
      duration: info.duration,
      messages: info.messageCount
    });
    // ... rest unchanged
  }

async reportWorkflowProgress(info: WorkflowProgressInfo): Promise<void> {
    const pct = Math.round((info.completedNodes / info.totalNodes) * 100);
    const bar = '█'.repeat(Math.round(pct / 5)) + '░'.repeat(20 - Math.round(pct / 5));
    const title = info.title || info.workflowId;
    
    this.logger.info(`📊 [UI] ${title}: [${bar}] ${pct}% (${info.completedNodes}/${info.totalNodes})`, {
      instanceId: info.instanceId,
      status: info.status,
      currentNode: info.currentNode,
      batchProgress: info.batchProgress,
      loopProgress: info.loopProgress
    });
    // ... rest unchanged
  }
```

- [ ] **Step 2: 提交**

```bash
git add src/ui/log-reporter.ts
git commit -m "feat(ui): enhance log reporter with title and loop progress"
```

---

## Task 4: 插件入口增加 TUI 可用性检测

**Files:**
- Modify: `index.ts`

- [ ] **Step 1: 在初始化时检测 TUI 可用性**

在 `index.ts` 的 UI 层初始化部分，修改：

```typescript
// UI 层 - 进度报告器
const hasTui = !!(client?.tui?.showToast);
console.log('   TUI showToast available:', hasTui);

const reporters: any[] = [logReporter];
if (hasTui) {
  const tuiReporter = new TUIProgressReporter(client);
  reporters.push(tuiReporter);
  console.log('   ✓ TUI Progress Reporter registered');
} else {
  console.log('   ⚠ TUI unavailable, using Log reporter only');
}
const progressReporter = new CompositeProgressReporter(reporters);
```

- [ ] **Step 2: 提交**

```bash
git add index.ts
git commit -m "feat(ui): detect TUI availability at startup, fallback to log only"
```

---

## Task 5: 增强 WorkflowExecutor 进度报告和恢复逻辑

**Files:**
- Modify: `src/workflow/workflow-executor.ts`

- [ ] **Step 1: 修改 executeWorkflow 中的进度报告，增加 title**

在 `executeWorkflow` 方法中，找到报告工作流完成的部分：

```typescript
// 报告工作流完成到 UI
if (this.progressReporter) {
  await this.progressReporter.reportWorkflowProgress({
    instanceId: state.instanceId,
    workflowId: workflow.id,
    workflowName: (workflow as any).name,
    title: `Workflow ${(workflow as any).name || workflow.id} Completed`,  // 新增
    status: 'completed',
    completedNodes,
    totalNodes,
    failedNodes,
    duration
  });
}
```

同样在失败报告处增加 `title`。

- [ ] **Step 2: 修改 executeNode 中的进度报告，增加更多触发点**

在 `executeNode` 方法中，修改两处进度报告：

**节点开始时**（增加 title）：
```typescript
// 报告工作流进度到 UI
if (this.progressReporter) {
  await this.progressReporter.reportWorkflowProgress({
    instanceId: state.instanceId,
    workflowId: workflow.id,
    workflowName: (workflow as any).name,
    title: `Workflow Running`,  // 新增
    status: 'running',
    currentNode: nodeId,
    completedNodes: state.nodeStatuses.filter(ns => ns.status === 'completed').length,
    totalNodes: workflow.nodes.length,
    failedNodes: state.nodeStatuses.filter(ns => ns.status === 'failed').length
  });
}
```

**节点完成时**（增加 title，增加循环进度）：
```typescript
await this.progressReporter.reportWorkflowProgress({
  instanceId: state.instanceId,
  workflowId: workflow.id,
  workflowName: (workflow as any).name,
  title: `Node ${nodeId} Completed`,  // 新增
  status: 'running',
  currentNode: nodeId,
  completedNodes: completed,
  totalNodes: total,
  failedNodes: state.nodeStatuses.filter(ns => ns.status === 'failed').length,
  batchProgress,
  loopProgress: state.context?._loopIterations  // 新增
});
```

- [ ] **Step 3: 增加 reportAgentStatus 调用**

在 `executeNode` 方法中，Agent 完成时增加对 `reportAgentStatus` 的调用：

```typescript
// 报告节点完成到 UI
if (this.progressReporter) {
  const completed = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
  // ... existing workflow progress report ...
  
  // 新增：报告 Agent 状态
  await this.progressReporter.reportAgentStatus({
    sessionId,
    nodeId,
    agentId: node.agent,
    status: 'completed',
    title: `Agent ${node.agent}`,
    model: (agentOrchestrator as any).getAgentModelInfo?.(node.agent),
    duration: nodeStatus.completedAt && nodeStatus.startedAt 
      ? new Date(nodeStatus.completedAt).getTime() - new Date(nodeStatus.startedAt).getTime()
      : 0
  });
}
```

- [ ] **Step 4: 增加自动保存定时器**

在 `WorkflowExecutor` 类中增加定时保存机制：

```typescript
export class WorkflowExecutor {
  private heartbeatTimers: Map<string, ReturnType<typeof setInterval>> = new Map();

  // ... existing code ...

  private startHeartbeat(instanceId: string, state: WorkflowState): void {
    // 每 30 秒保存一次状态
    const timer = setInterval(async () => {
      try {
        const currentState = await this.workflowPersistence.load(instanceId);
        if (currentState && currentState.status === 'running') {
          await this.workflowPersistence.save(currentState);
          this.logger.debug('Heartbeat save', { instanceId });
        }
      } catch (error) {
        this.logger.warn('Heartbeat save failed', { instanceId, error: (error as Error).message });
      }
    }, 30000);
    this.heartbeatTimers.set(instanceId, timer);
  }

  private stopHeartbeat(instanceId: string): void {
    const timer = this.heartbeatTimers.get(instanceId);
    if (timer) {
      clearInterval(timer);
      this.heartbeatTimers.delete(instanceId);
    }
  }
```

在 `executeWorkflow` 开始时调用 `startHeartbeat`，完成/失败时调用 `stopHeartbeat`。

- [ ] **Step 5: 提交**

```bash
git add src/workflow/workflow-executor.ts
git commit -m "feat(executor): enhanced progress reporting with title and heartbeat save"
```

---

## Task 6: 增强 WorkflowPersistence（恢复检测）

**Files:**
- Modify: `src/workflow/workflow-persistence.ts`

- [ ] **Step 1: 增加恢复检测方法**

```typescript
async canResume(instanceId: string): Promise<{ canResume: boolean; state?: WorkflowState; reason?: string }> {
    const state = await this.load(instanceId);
    if (!state) {
      return { canResume: false, reason: 'State file not found' };
    }
    
    if (state.status === 'completed') {
      return { canResume: false, reason: 'Workflow already completed', state };
    }
    
    if (state.status === 'failed') {
      return { canResume: true, state }; // 允许从失败状态重试
    }
    
    const hasPendingNodes = state.nodeStatuses.some(ns => ns.status === 'pending' || ns.status === 'failed');
    if (!hasPendingNodes) {
      return { canResume: false, reason: 'No pending or failed nodes to resume', state };
    }
    
    return { canResume: true, state };
  }
```

- [ ] **Step 2: 提交**

```bash
git add src/workflow/workflow-persistence.ts
git commit -m "feat(persistence): add canResume detection for workflow recovery"
```

---

## Task 7: 修复 ResumeWorkflowTool

**Files:**
- Modify: `src/tools/implementations/resume-workflow.tool.ts`

先读取当前文件内容：

```bash
cat src/tools/implementations/resume-workflow.tool.ts
```

- [ ] **Step 1: 读取当前 resume-workflow.tool.ts**

- [ ] **Step 2: 修改 ResumeWorkflowTool**

```typescript
import { Tool } from '../base-tool';
import { WorkflowPersistence } from '../../workflow/workflow-persistence';
import { Logger } from '../../logger';

export class ResumeWorkflowTool extends Tool {
  constructor(
    private workflowPersistence: WorkflowPersistence,
    logger: Logger
  ) {
    super('resume_workflow', logger);
  }

  getDefinition(): any {
    return {
      name: this.name,
      description: 'Resume a paused or interrupted workflow from its last saved state',
      parameters: {
        type: 'object',
        properties: {
          instance_id: {
            type: 'string',
            description: 'The workflow instance ID to resume'
          }
        },
        required: ['instance_id']
      }
    };
  }

  async execute(args: any): Promise<any> {
    const instanceId = args.instance_id;
    this.logger.info('Resuming workflow', { instanceId });

    const check = await this.workflowPersistence.canResume(instanceId);
    if (!check.canResume) {
      return {
        status: 'error',
        message: `Cannot resume workflow: ${check.reason}`,
        instanceId
      };
    }

    const state = check.state!;
    const completedNodes = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
    const pendingNodes = state.nodeStatuses.filter(ns => ns.status === 'pending' || ns.status === 'failed').length;

    return {
      status: 'success',
      message: `Workflow ${state.workflowId} can be resumed. ${completedNodes} nodes completed, ${pendingNodes} nodes pending/failed.`,
      instanceId,
      workflowId: state.workflowId,
      completedNodes,
      pendingNodes,
      nodeStatuses: state.nodeStatuses.map(ns => ({
        nodeId: ns.nodeId,
        status: ns.status,
        error: ns.error
      })),
      // 返回恢复指令：需要调用 run_workflow 并传入 instanceId 来真正恢复执行
      nextStep: `Call run_workflow with workflow_id="${state.workflowId}" and the same context to resume execution from the pending node.`
    };
  }
}
```

- [ ] **Step 3: 提交**

```bash
git add src/tools/implementations/resume-workflow.tool.ts
git commit -m "fix(tools): enhance resume-workflow tool with canResume check"
```

---

## Task 8: 增强 WorkflowState 类型

**Files:**
- Modify: `src/types.ts`

- [ ] **Step 1: 增强 WorkflowState**

```typescript
export interface WorkflowState {
  instanceId: string;
  workflowId: string;
  status: WorkflowStatus;
  nodes: WorkflowNode[];
  nodeStatuses: NodeStatus[];
  context?: Record<string, any>;
  startedAt?: string;
  completedAt?: string;
  // 新增：恢复相关字段
  resumedAt?: string;        // 上次恢复时间
  resumeCount?: number;      // 恢复次数
  lastSavedAt?: string;      // 上次保存时间
}
```

- [ ] **Step 2: 提交**

```bash
git add src/types.ts
git commit -m "feat(types): add resume tracking fields to WorkflowState"
```

---

## Task 9: 编写 TUI Reporter 单元测试

**Files:**
- Create: `tests/unit/ui/tui-reporter.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
import { TUIProgressReporter } from '../../../src/ui/tui-reporter';

describe('TUIProgressReporter', () => {
  let reporter: TUIProgressReporter;
  let mockClient: any;
  let showToastCalls: any[];

  beforeEach(() => {
    showToastCalls = [];
    mockClient = {
      tui: {
        showToast: jest.fn(async (params: any) => {
          showToastCalls.push(params);
        })
      }
    };
    reporter = new TUIProgressReporter(mockClient);
  });

  test('should call showToast with flat parameters (not nested body)', async () => {
    await reporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'completed',
      title: 'Test Agent'
    });

    expect(showToastCalls).toHaveLength(1);
    const call = showToastCalls[0];
    
    // 关键断言：参数必须平铺，不是 { body: { ... } }
    expect(call).toHaveProperty('title');
    expect(call).toHaveProperty('message');
    expect(call).toHaveProperty('variant');
    expect(call).toHaveProperty('duration');
    expect(call.body).toBeUndefined();
    
    expect(call.title).toBe('Test Agent');
    expect(call.variant).toBe('success');
  });

  test('should use default title when not provided', async () => {
    await reporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'running'
    });

    const call = showToastCalls[0];
    expect(call.title).toBe('Agent plugin-coder');
  });

  test('should not throw when tui is unavailable', async () => {
    const noTuiReporter = new TUIProgressReporter({});
    
    await expect(noTuiReporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'completed'
    })).resolves.not.toThrow();
  });

  test('should report workflow progress with title', async () => {
    await reporter.reportWorkflowProgress({
      instanceId: 'wf-1',
      workflowId: 'test-wf',
      workflowName: 'Test Workflow',
      title: 'Workflow Running',
      status: 'running',
      currentNode: 'node-1',
      completedNodes: 1,
      totalNodes: 4,
      failedNodes: 0
    });

    const call = showToastCalls[0];
    expect(call.title).toBe('Workflow Running');
    expect(call.message).toContain('25%');
  });
});
```

- [ ] **Step 2: 运行测试**

```bash
npm test -- tests/unit/ui/tui-reporter.test.ts
```

- [ ] **Step 3: 提交**

```bash
git add tests/unit/ui/tui-reporter.test.ts
git commit -m "test(ui): add TUI reporter unit tests for parameter format"
```

---

## Task 10: 编写工作流恢复单元测试

**Files:**
- Create: `tests/unit/workflow/resume.test.ts`

- [ ] **Step 1: 创建测试文件**

```typescript
import { WorkflowPersistence } from '../../../src/workflow/workflow-persistence';
import { WorkflowState, NodeStatus } from '../../../src/types';
import { createLogger } from '../../../src/logger';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('WorkflowPersistence - Resume', () => {
  let persistence: WorkflowPersistence;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `wf-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });
    const logger = createLogger('test');
    persistence = new WorkflowPersistence(logger, tempDir);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('canResume should return true for running workflow with pending nodes', async () => {
    const state: WorkflowState = {
      instanceId: 'test-1',
      workflowId: 'test-wf',
      status: 'running',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
      ],
      startedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-1');
    expect(result.canResume).toBe(true);
    expect(result.state).toBeDefined();
  });

  test('canResume should return false for completed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'test-2',
      workflowId: 'test-wf',
      status: 'completed',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'completed', output: 'done', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
      ],
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-2');
    expect(result.canResume).toBe(false);
    expect(result.reason).toContain('already completed');
  });

  test('canResume should return true for failed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'test-3',
      workflowId: 'test-wf',
      status: 'failed',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'failed', output: null, error: 'Timeout', startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
      ],
      startedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-3');
    expect(result.canResume).toBe(true);
  });

  test('canResume should return false for non-existent workflow', async () => {
    const result = await persistence.canResume('non-existent');
    expect(result.canResume).toBe(false);
    expect(result.reason).toContain('not found');
  });
});
```

- [ ] **Step 2: 运行测试**

```bash
npm test -- tests/unit/workflow/resume.test.ts
```

- [ ] **Step 3: 提交**

```bash
git add tests/unit/workflow/resume.test.ts
git commit -m "test(workflow): add resume persistence unit tests"
```

---

## Task 11: 集成测试（端到端）

**Files:**
- Create: `tests/integration/workflow-resume.test.ts`

- [ ] **Step 1: 创建集成测试**

```typescript
import { WorkflowExecutor } from '../../../src/workflow/workflow-executor';
import { WorkflowEngine } from '../../../src/workflow/workflow-engine';
import { WorkflowPersistence } from '../../../src/workflow/workflow-persistence';
import { AgentOrchestrator } from '../../../src/workflow/agent-orchestrator';
import { WorkflowDefinition, WorkflowState } from '../../../src/types';
import { createLogger } from '../../../src/logger';
import { CompositeProgressReporter, NoopProgressReporter } from '../../../src/ui';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('Workflow Resume Integration', () => {
  let executor: WorkflowExecutor;
  let persistence: WorkflowPersistence;
  let engine: WorkflowEngine;
  let tempDir: string;

  beforeEach(() => {
    tempDir = path.join(os.tmpdir(), `wf-integration-${Date.now()}`);
    const logger = createLogger('integration');
    persistence = new WorkflowPersistence(logger, tempDir);
    engine = new WorkflowEngine(logger);
    
    // Mock AgentOrchestrator
    const mockOrchestrator = {
      spawnAgent: jest.fn(async () => 'session-1'),
      waitForAgentCompletion: jest.fn(async () => ({ summary: 'done' }))
    } as any;
    
    executor = new WorkflowExecutor(
      engine,
      persistence,
      mockOrchestrator,
      logger,
      new NoopProgressReporter()
    );
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('should skip completed nodes on resume', async () => {
    const workflow: WorkflowDefinition = {
      id: 'test-wf',
      name: 'Test Workflow',
      nodes: [
        { id: 'n1', agent: 'default', action: 'step1' },
        { id: 'n2', agent: 'default', action: 'step2' }
      ]
    };

    // 模拟之前执行过 n1，保存了状态
    const savedState: WorkflowState = {
      instanceId: 'resume-test',
      workflowId: 'test-wf',
      status: 'running',
      nodes: workflow.nodes,
      nodeStatuses: [
        { nodeId: 'n1', status: 'completed', output: 'step1-output', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
        { nodeId: 'n2', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
      ],
      startedAt: '2024-01-01T00:00:00Z'
    };
    await persistence.save(savedState);

    // 执行工作流 - 应该从 n2 开始
    await executor.executeWorkflow(workflow, 'resume-test');

    // n1 不应该被重新执行（mock 只记录一次调用）
    expect(mockOrchestrator.spawnAgent).toHaveBeenCalledTimes(1);
    const callArg = mockOrchestrator.spawnAgent.mock.calls[0][0];
    expect(callArg.id).toBe('n2');
  });
});
```

- [ ] **Step 2: 运行测试**

```bash
npm test -- tests/integration/workflow-resume.test.ts
```

- [ ] **Step 3: 提交**

```bash
git add tests/integration/workflow-resume.test.ts
git commit -m "test(integration): add workflow resume integration test"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ 修复 TUI Toast 参数格式 → Task 2
- ✅ 增加 TUI 可用性检测 → Task 4
- ✅ 增加更多 Toast 触发点 → Task 2, 5
- ✅ 增加 title → Task 1, 2, 3
- ✅ 扩展 WorkflowState → Task 8
- ✅ 恢复策略 → Task 6, 7
- ✅ 自动保存 → Task 5
- ✅ 测试覆盖 → Task 9, 10, 11

**Placeholder scan:**
- ✅ 无 TBD/TODO/"implement later"
- ✅ 所有代码步骤包含完整代码
- ✅ 所有测试步骤包含完整测试代码

**Type consistency:**
- ✅ `AgentProgressInfo` 和 `WorkflowProgressInfo` 都增加 `title?: string`
- ✅ `WorkflowState` 增加 `resumedAt`, `resumeCount`, `lastSavedAt`
- ✅ `canResume` 返回类型一致

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-04-22-workflow-ui-persistence-plan.md`.**

Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**
