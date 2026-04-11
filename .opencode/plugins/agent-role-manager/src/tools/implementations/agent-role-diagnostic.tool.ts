/**
 * Agent Role Diagnostic Tool
 * 诊断工具 - 显示系统状态
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { AgentRegistry } from '../../agent-registry';
import { Logger } from '../../logger';

export class AgentRoleDiagnosticTool extends BaseTool {
  name = 'agent_role_diagnostic';
  description = '运行 Agent Role Manager 诊断，显示所有可用的 Agent 角色和系统状态';
  parameters = z.object({});

  constructor(
    private agentRegistry: AgentRegistry,
    private logger: Logger
  ) {
    super();
  }

  async execute(_args: any, _context: ToolContext): Promise<string> {
    this.logger.info('Diagnostic tool executed');
    
    const agents = this.agentRegistry.getAll();
    
    if (agents.length === 0) {
      return '暂无 Agent 角色注册';
    }

    const agentList = agents.map(agent => {
      const skills = (agent.skills || []).join(', ') || '无';
      const hasTemplates = agent.task_templates && Object.keys(agent.task_templates).length > 0;
      return `• ${agent.id}: ${agent.name}\n  技能: ${skills}${hasTemplates ? '\n  有任务模板' : ''}`;
    }).join('\n\n');

    return `Agent Role Manager 诊断结果\n${'='.repeat(50)}\n\n总 Agent 数: ${agents.length}\n\n可用 Agent:\n${agentList}`;
  }
}
