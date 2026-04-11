/**
 * Spawn SubAgent 工具
 * 启动一个 SubAgent 并分配任务
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { SessionManager } from '../../core/session-manager';
import { AgentRegistry } from '../../agent-registry';
import { PromptInjector } from '../../prompts/prompt-injector';
import { Logger } from '../../logger';

export interface SubAgentConfig {
  target_agent: string;
  task_type?: string;
  task_description?: string;
  task_params?: Record<string, any>;
  inherit_role?: boolean;
}

export class SpawnSubAgentTool extends BaseTool {
  name = 'spawn_subagent';
  description = '启动一个 SubAgent 来执行特定任务';
  parameters = z.object({
    agent_role: z.string().describe('SubAgent 的角色（如 "frontend-dev", "code-reviewer"）'),
    task_type: z.string().optional().describe('预定义任务模板类型'),
    task_description: z.string().optional().describe('自定义任务描述'),
    task_params: z.record(z.any()).optional().describe('任务模板变量'),
    inherit_role: z.boolean().optional().describe('是否继承角色（默认 true）')
  });

  constructor(
    private sessionManager: SessionManager,
    private agentRegistry: AgentRegistry,
    private promptInjector: PromptInjector,
    private client: any,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const sessionId = this.getSessionId(context);
    const validated = this.validateArgs(args);

    this.logger.info('Tool spawn_subagent called', {
      sessionId,
      agent_role: validated.agent_role
    });

    try {
      // 确定目标 Agent
      const targetAgentId = await this.selectAgent(sessionId, validated);
      const targetAgent = this.agentRegistry.get(targetAgentId);

      if (!targetAgent) {
        return `错误: 找不到 Agent "${targetAgentId}"`;
      }

      // 创建 SubAgent
      const subagent = await this.sessionManager.createSubAgent(
        sessionId,
        `SubAgent: ${targetAgent.name}`,
        {
          agentRoleConfig: {
            target_agent: targetAgentId,
            task_type: validated.task_type,
            task_description: validated.task_description,
            task_params: validated.task_params
          }
        }
      );

      const subagentId = subagent.id;

      // 初始化 SubAgent 状态
      await this.initializeSubAgent(subagentId, sessionId, targetAgentId);

      // 准备任务提示词
      const taskPrompt = this.prepareTaskPrompt(validated, targetAgent);
      if (taskPrompt) {
        await this.sendTaskPrompt(subagentId, taskPrompt);
        await this.sessionManager.markTaskInjected(subagentId);
      }

      this.logger.info('SubAgent launch completed', { subagentId });

      return `SubAgent 已启动\nID: ${subagentId}\n角色: ${targetAgent.name}\n任务: ${validated.task_description || validated.task_type || '未指定'}`;
    } catch (error) {
      this.logger.error('spawn_subagent failed', { error: (error as Error).message });
      return `启动失败: ${(error as Error).message}`;
    }
  }

  private async selectAgent(parentSessionId: string, config: any): Promise<string> {
    if (config.agent_role && config.inherit_role !== false) {
      return config.agent_role;
    }

    const parentAgent = await this.sessionManager.getCurrentAgent(parentSessionId);
    if (parentAgent) {
      this.logger.debug('Inheriting agent from parent', { parentSessionId, parentAgent });
      return parentAgent;
    }

    return 'default';
  }

  private async initializeSubAgent(
    subagentId: string,
    parentSessionId: string,
    agentId: string
  ): Promise<void> {
    await this.sessionManager.setCurrentAgent(subagentId, agentId, 'SubAgent initialization');
    await this.sessionManager.setInheritedFrom(subagentId, parentSessionId);
  }

  private prepareTaskPrompt(config: any, agent: any): string | null {
    if (config.task_description) {
      return config.task_description;
    }

    if (config.task_type && agent.task_templates?.[config.task_type]) {
      const template = agent.task_templates[config.task_type];
      return this.promptInjector.renderTemplate(template, config.task_params || {});
    }

    this.logger.warn('No task specified for SubAgent', { agent: agent.id });
    return null;
  }

  private async sendTaskPrompt(subagentId: string, taskPrompt: string): Promise<void> {
    try {
      await this.client.session.prompt({
        path: { id: subagentId },
        body: {
          noReply: true,
          parts: [{ type: 'text', text: taskPrompt }]
        }
      });
    } catch (error) {
      this.logger.error('Failed to send task prompt', { subagentId, error: (error as Error).message });
    }
  }
}