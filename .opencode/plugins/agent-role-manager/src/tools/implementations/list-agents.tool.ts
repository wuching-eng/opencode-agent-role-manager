/**
 * List Agents 工具
 * 列出所有可用的 Agent 角色
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { AgentRegistry } from '../../agent-registry';
import { Logger } from '../../logger';

export class ListAgentsTool extends BaseTool {
  name = 'list_agents';
  description = '列出所有可用的 Agent 角色';
  parameters = z.object({});

  constructor(
    private agentRegistry: AgentRegistry,
    private logger: Logger
  ) {
    super();
  }

  async execute(): Promise<string> {
    this.logger.debug('Tool list_agents called');

    try {
      const agents = this.agentRegistry.getAll();
      
      if (agents.length === 0) {
        return '暂无可用的 Agent 角色';
      }

      const agentList = agents.map(agent => {
        const skills = agent.skills || [];
        const hasTemplates = agent.task_templates && Object.keys(agent.task_templates).length > 0;
        return `- ${agent.id}: ${agent.name} (${skills.length} 技能${hasTemplates ? ', 有模板' : ''})`;
      }).join('\n');

      return `可用 Agent 角色（共 ${agents.length} 个）:\n${agentList}`;
    } catch (error) {
      this.logger.error('list_agents failed', { error: (error as Error).message });
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
