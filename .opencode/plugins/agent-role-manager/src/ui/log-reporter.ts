/**
 * Log Progress Reporter
 * 通过 Logger 和 client.app.log 记录进度
 */

import { IProgressReporter, AgentProgressInfo, WorkflowProgressInfo } from './progress-reporter';
import { Logger } from '../logger';

export class LogProgressReporter implements IProgressReporter {
  constructor(
    private logger: Logger,
    private client?: any
  ) {}

  async reportAgentStatus(info: AgentProgressInfo): Promise<void> {
    const emoji = info.status === 'completed' ? '✅' : info.status === 'failed' ? '❌' : '🔄';
    const title = info.title || `Agent ${info.agentId}`;
    this.logger.info(`${emoji} [UI] ${title} (${info.nodeId}) ${info.status}`, {
      sessionId: info.sessionId,
      model: info.model,
      duration: info.duration,
      messages: info.messageCount
    });

    // 同时发送到 app.log
    if (this.client?.app?.log) {
      try {
        await this.client.app.log({
          body: {
            service: 'agent-role-manager',
            level: info.status === 'failed' ? 'error' : 'info',
            message: `Agent ${info.agentId} (${info.nodeId}) ${info.status}`,
            extra: { sessionId: info.sessionId, model: info.model }
          }
        });
      } catch {
        // 忽略
      }
    }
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

    if (this.client?.app?.log && (info.status === 'completed' || info.status === 'failed')) {
      try {
        await this.client.app.log({
          body: {
            service: 'agent-role-manager',
            level: info.status === 'failed' ? 'error' : 'info',
            message: `Workflow ${info.workflowId} ${info.status}: ${pct}%`,
            extra: { instanceId: info.instanceId, duration: info.duration }
          }
        });
      } catch {
        // 忽略
      }
    }
  }

  async reportMessage(level: 'info' | 'success' | 'warning' | 'error', message: string, details?: Record<string, any>): Promise<void> {
    const method = level === 'error' ? 'error' : level === 'warning' ? 'warn' : 'info';
    this.logger[method](`[UI] ${message}`, details);
  }
}
