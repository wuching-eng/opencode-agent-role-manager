/**
 * Switch Agent 工具
 * 切换当前 Session 的 Agent 角色
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { SessionManager } from '../../core/session-manager';
import { AgentRegistry } from '../../agent-registry';
import { Logger } from '../../logger';

export class SwitchAgentTool extends BaseTool {
  name = 'switch_agent';
  description = '切换当前 Session 的 Agent 角色';
  parameters = z.object({
    agent: z.string().describe('目标 Agent ID'),
    reason: z.string().optional().describe('切换原因')
  });

  constructor(
    private sessionManager: SessionManager,
    private agentRegistry: AgentRegistry,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const sessionId = this.getSessionId(context);
    const validated = this.validateArgs(args);

    this.logger.info('Tool switch_agent called', {
      sessionId,
      agent: validated.agent
    });

    try {
      // 验证 Agent 是否存在
      if (!this.agentRegistry.has(validated.agent)) {
        const available = this.agentRegistry.getAll().map(a => a.id);
        return `错误: Agent "${validated.agent}" 不存在\n可用角色: ${available.join(', ')}`;
      }

      // 切换 Agent
      await this.sessionManager.setCurrentAgent(sessionId, validated.agent, validated.reason);

      const agent = this.agentRegistry.get(validated.agent);
      this.logger.info('switch_agent completed', { agent: validated.agent });

      return `已切换到 ${agent?.name || validated.agent}`;
    } catch (error) {
      this.logger.error('switch_agent failed', { error: (error as Error).message });
      return `切换失败: ${(error as Error).message}`;
    }
  }
}
