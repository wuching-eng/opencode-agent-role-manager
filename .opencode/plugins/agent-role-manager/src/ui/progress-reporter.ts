/**
 * Progress Reporter Interface
 * 进度报告器接口 - 用于将工作流和 Agent 进度显示到 UI
 * 
 * 设计原则：
 * 1. 核心逻辑（WorkflowExecutor, AgentOrchestrator）只依赖此接口
 * 2. 具体 UI 实现（TUI Toast, Log, WebSocket 等）通过实现此接口注入
 * 3. 支持组合多个 reporter（CompositePattern）
 */

export interface AgentProgressInfo {
  sessionId: string;
  nodeId: string;
  agentId: string;
  status: 'running' | 'completed' | 'failed' | 'interrupted';
  title?: string;
  model?: string;
  duration?: number;
  messageCount?: number;
  lastMessage?: string;
}

export interface WorkflowProgressInfo {
  instanceId: string;
  workflowId: string;
  workflowName?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'paused';
  title?: string;
  currentNode?: string;
  completedNodes: number;
  totalNodes: number;
  failedNodes: number;
  batchProgress?: {
    currentBatch: number;
    totalBatches: number;
    batchSize?: number;
  };
  loopProgress?: Record<string, number>;
  duration?: number;
}

export interface IProgressReporter {
  /**
   * 报告 Agent 状态变化
   */
  reportAgentStatus(info: AgentProgressInfo): Promise<void>;

  /**
   * 报告工作流进度
   */
  reportWorkflowProgress(info: WorkflowProgressInfo): Promise<void>;

  /**
   * 报告一般性进度消息
   */
  reportMessage(level: 'info' | 'success' | 'warning' | 'error', message: string, details?: Record<string, any>): Promise<void>;
}

/**
 * 组合进度报告器 - 将消息转发给多个 reporter
 */
export class CompositeProgressReporter implements IProgressReporter {
  constructor(private reporters: IProgressReporter[]) {}

  async reportAgentStatus(info: AgentProgressInfo): Promise<void> {
    await Promise.all(this.reporters.map(r => r.reportAgentStatus(info).catch(() => {})));
  }

  async reportWorkflowProgress(info: WorkflowProgressInfo): Promise<void> {
    await Promise.all(this.reporters.map(r => r.reportWorkflowProgress(info).catch(() => {})));
  }

  async reportMessage(level: 'info' | 'success' | 'warning' | 'error', message: string, details?: Record<string, any>): Promise<void> {
    await Promise.all(this.reporters.map(r => r.reportMessage(level, message, details).catch(() => {})));
  }
}

/**
 * 空进度报告器 - 用于测试或禁用 UI 的场景
 */
export class NoopProgressReporter implements IProgressReporter {
  async reportAgentStatus(): Promise<void> {}
  async reportWorkflowProgress(): Promise<void> {}
  async reportMessage(): Promise<void> {}
}
