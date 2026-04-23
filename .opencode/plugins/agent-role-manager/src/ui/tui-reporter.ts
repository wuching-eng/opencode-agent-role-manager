/**
 * TUI Progress Reporter
 * 使用 OpenCode TUI API 显示进度（Toast 通知）
 * 
 * SDK showToast 签名:
 *   client.tui.showToast({ title?, message, variant?, duration? })
 * 
 * 注意：参数必须平铺传递，不是 { body: { ... } }
 */

import { IProgressReporter, AgentProgressInfo, WorkflowProgressInfo } from './progress-reporter';

export class TUIProgressReporter implements IProgressReporter {
  constructor(private client: any) {}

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
}
