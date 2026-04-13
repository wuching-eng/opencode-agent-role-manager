/**
 * List Active Sessions Tool
 * 列出当前活跃的会话和Agent状态
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { SessionMonitor } from '../../core/session-monitor';
import { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import { Logger } from '../../logger';

export class ListActiveSessionsTool extends BaseTool {
  name = 'list_active_sessions';
  description = '列出当前活跃的会话、最近的工具调用和Agent执行状态';
  parameters = z.object({
    limit: z.number().optional().describe('最多显示的会话数量（默认10）'),
    include_completed: z.boolean().optional().describe('是否包含已完成的会话（默认false）')
  });

  constructor(
    private sessionMonitor: SessionMonitor,
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const limit = args.limit || 10;
    const includeCompleted = args.include_completed || false;

    try {
      let sessions = this.sessionMonitor.getRecentSessions(limit * 2);
      if (!includeCompleted) {
        sessions = sessions.filter(s => {
          const agentState = this.agentOrchestrator.getAgentState(s.sessionId);
          if (agentState) {
            return agentState.status !== 'completed';
          }
          // Check if has recent activity in last 5 minutes
          const lastMsg = s.messages[s.messages.length - 1];
          const lastTool = s.toolCalls[s.toolCalls.length - 1];
          const lastActivity = Math.max(
            s.createdAt,
            lastMsg?.timestamp || 0,
            lastTool?.timestamp || 0
          );
          return Date.now() - lastActivity < 300000;
        }).slice(0, limit);
      } else {
        sessions = sessions.slice(0, limit);
      }

      if (sessions.length === 0) {
        return '当前没有活跃的会话记录。';
      }

      let output = `活跃会话监控\n${'='.repeat(60)}\n\n`;
      output += `总计显示: ${sessions.length} 个会话\n\n`;

      for (const session of sessions) {
        const agentState = this.agentOrchestrator.getAgentState(session.sessionId);
        output += `📋 Session: ${session.sessionId}\n`;
        output += `   创建时间: ${new Date(session.createdAt).toLocaleString()}\n`;

        if (agentState) {
          const statusEmoji = agentState.status === 'running' ? '🟢' :
                              agentState.status === 'completed' ? '✅' :
                              agentState.status === 'failed' ? '❌' : '⏸️';
          output += `   Agent状态: ${statusEmoji} ${agentState.status}\n`;
          output += `   Agent角色: ${agentState.agent_id}\n`;
          output += `   节点ID: ${agentState.node_id}\n`;
          if (agentState.started_at) {
            output += `   开始时间: ${new Date(agentState.started_at).toLocaleString()}\n`;
          }
          if (agentState.completed_at) {
            output += `   完成时间: ${new Date(agentState.completed_at).toLocaleString()}\n`;
          }
          if (agentState.error) {
            output += `   错误: ${agentState.error}\n`;
          }
        }

        if (session.messages.length > 0) {
          output += `   最近消息:\n`;
          const recentMessages = session.messages.slice(-3);
          for (const msg of recentMessages) {
            const emoji = msg.role === 'user' ? '👤' : msg.role === 'assistant' ? '🤖' : '📌';
            const preview = msg.content.substring(0, 60).replace(/\n/g, ' ');
            output += `      ${emoji} [${new Date(msg.timestamp).toLocaleTimeString()}] ${preview}${msg.content.length > 60 ? '...' : ''}\n`;
          }
        }

        if (session.toolCalls.length > 0) {
          output += `   最近工具调用:\n`;
          const recentTools = session.toolCalls.slice(-3);
          for (const tool of recentTools) {
            const duration = tool.duration ? `(${tool.duration}ms)` : '';
            const resultPreview = tool.result
              ? typeof tool.result === 'string'
                ? tool.result.substring(0, 40).replace(/\n/g, ' ')
                : JSON.stringify(tool.result).substring(0, 40)
              : 'N/A';
            output += `      🔧 ${tool.toolName} ${duration}\n`;
            output += `         结果: ${resultPreview}${typeof tool.result === 'string' && tool.result.length > 40 ? '...' : ''}\n`;
          }
        }

        output += `\n`;
      }

      return output;
    } catch (error) {
      this.logger.error('list_active_sessions failed', { error: (error as Error).message });
      return `获取会话状态失败: ${(error as Error).message}`;
    }
  }
}
