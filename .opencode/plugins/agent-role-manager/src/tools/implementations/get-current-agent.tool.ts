/**
 * Get Current Agent 工具
 * 获取当前 Session 的 Agent 信息
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { SessionManager } from '../../core/session-manager';
import { AgentRegistry } from '../../agent-registry';
import { Logger } from '../../logger';

export class GetCurrentAgentTool extends BaseTool {
  name = 'get_current_agent';
  description = '获取当前 Session 的 Agent 信息';
  parameters = z.object({});

  constructor(
    private sessionManager: SessionManager,
    private agentRegistry: AgentRegistry,
    private logger: Logger
  ) {
    super();
  }

  async execute(_args: any, context: ToolContext): Promise<string> {
    const sessionId = this.getSessionId(context);

    this.logger.debug('Tool get_current_agent called', { sessionId });

    try {
      const agentId = await this.sessionManager.getCurrentAgent(sessionId);
      if (!agentId) {
        return '当前 Session 没有设置 Agent';
      }

      const agent = this.agentRegistry.get(agentId);
      const skills = agent?.skills || [];

      return `当前 Agent: ${agent?.name || agentId}\n技能: ${skills.join(', ') || '无'}`;
    } catch (error) {
      this.logger.error('get_current_agent failed', { error: (error as Error).message });
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
