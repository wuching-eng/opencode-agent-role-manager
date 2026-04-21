/**
 * TUI Progress Reporter
 * 使用 OpenCode TUI API 显示进度（Toast 通知）
 */

import { IProgressReporter, AgentProgressInfo, WorkflowProgressInfo } from './progress-reporter';

export class TUIProgressReporter implements IProgressReporter {
  constructor(private client: any) {}

  async reportAgentStatus(info: AgentProgressInfo): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    const emoji = info.status === 'completed' ? '✅' : info.status === 'failed' ? '❌' : '🔄';
    const message = `${emoji} Agent ${info.agentId} (${info.nodeId}) ${info.status}`;
    
    try {
      await this.client.tui.showToast({
        body: {
          message,
          variant: info.status === 'failed' ? 'error' : info.status === 'completed' ? 'success' : 'info',
          duration: info.status === 'running' ? 3000 : 5000
        }
      });
    } catch {
      // TUI 可能不可用，忽略错误
    }
  }

  async reportWorkflowProgress(info: WorkflowProgressInfo): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    const pct = Math.round((info.completedNodes / info.totalNodes) * 100);
    
    // 只在关键进度点显示 Toast，避免过于频繁
    const isMilestone = 
      info.status === 'completed' || 
      info.status === 'failed' ||
      (info.batchProgress && info.batchProgress.currentBatch % 5 === 0) ||
      pct % 25 === 0;

    if (!isMilestone) return;

    let message = `[${info.workflowName || info.workflowId}] ${pct}% (${info.completedNodes}/${info.totalNodes})`;
    
    if (info.batchProgress) {
      const batchPct = Math.round((info.batchProgress.currentBatch / info.batchProgress.totalBatches) * 100);
      message += ` | Batch ${info.batchProgress.currentBatch}/${info.batchProgress.totalBatches} (${batchPct}%)`;
    }

    if (info.currentNode) {
      message += ` | Current: ${info.currentNode}`;
    }

    try {
      await this.client.tui.showToast({
        body: {
          message,
          variant: info.status === 'completed' ? 'success' : info.status === 'failed' ? 'error' : 'info',
          duration: info.status === 'completed' ? 8000 : 4000
        }
      });
    } catch {
      // 忽略
    }
  }

  async reportMessage(level: 'info' | 'success' | 'warning' | 'error', message: string, details?: Record<string, any>): Promise<void> {
    if (!this.client?.tui?.showToast) return;

    try {
      await this.client.tui.showToast({
        body: {
          message,
          variant: level,
          duration: level === 'error' ? 6000 : 3000
        }
      });
    } catch {
      // 忽略
    }
  }
}
