/**
 * SubAgent 启动器模块
 * 处理 SubAgent 的启动和任务注入
 */

import { SubAgentLaunchConfig, AgentRole, SessionAgentState } from './types';
import { AgentRegistry } from './agent-registry';
import { SessionStore } from './session-store';
import { PromptInjector } from './prompts/prompt-injector';
import { Logger } from './logger';

export class SubAgentLauncher {
  private client: any;
  private agentRegistry: AgentRegistry;
  private sessionStore: SessionStore;
  private promptInjector: PromptInjector;
  private logger: Logger;

  constructor(
    client: any,
    agentRegistry: AgentRegistry,
    sessionStore: SessionStore,
    promptInjector: PromptInjector,
    logger: Logger
  ) {
    this.client = client;
    this.agentRegistry = agentRegistry;
    this.sessionStore = sessionStore;
    this.promptInjector = promptInjector;
    this.logger = logger;
  }

  /**
   * 启动 SubAgent
   */
  async launch(parentSessionId: string, config: SubAgentLaunchConfig): Promise<string> {
    this.logger.info('Launching SubAgent', {
      parentSessionId,
      targetAgent: config.target_agent,
      taskType: config.task_type
    });

    try {
      // 确定目标 Agent
      const targetAgentId = await this.selectAgent(parentSessionId, config);
      const targetAgent = this.agentRegistry.get(targetAgentId);

      if (!targetAgent) {
        throw new Error(`Target agent "${targetAgentId}" not found`);
      }

      this.logger.debug('Selected target agent', { agent: targetAgentId });

      // 创建 SubAgent
      const subagent = await this.client.session.create({
        body: {
          title: `SubAgent: ${targetAgent.name}`,
          parentId: parentSessionId,
          metadata: {
            agentRoleConfig: config
          }
        }
      });

      const subagentId = subagent.data.id;

      this.logger.info('SubAgent created', {
        subagentId,
        parentSessionId
      });

      // 初始化 SubAgent 状态
      await this.initializeSubAgent(subagentId, parentSessionId, targetAgentId);

      // 准备并发送任务
      const taskPrompt = this.prepareTaskPrompt(config, targetAgent);
      if (taskPrompt) {
        await this.sendTaskPrompt(subagentId, taskPrompt);
        await this.sessionStore.markTaskInjected(subagentId);
      }

      this.logger.info('SubAgent launch completed', { subagentId });

      return subagentId;
    } catch (error) {
      this.logger.error('Failed to launch SubAgent', {
        parentSessionId,
        error: (error as Error).message
      });
      throw error;
    }
  }

  /**
   * 选择目标 Agent
   */
  private async selectAgent(parentSessionId: string, config: SubAgentLaunchConfig): Promise<string> {
    // 如果明确指定了目标 Agent，使用指定的
    if (config.target_agent && config.inherit_role !== false) {
      return config.target_agent;
    }

    // 否则继承 Parent Agent
    const parentAgent = await this.sessionStore.getAgent(parentSessionId);
    if (parentAgent) {
      this.logger.debug('Inheriting agent from parent', {
        parentSessionId,
        parentAgent
      });
      return parentAgent;
    }

    // 最后使用默认 Agent
    return 'default';
  }

  /**
   * 初始化 SubAgent 状态
   */
  private async initializeSubAgent(
    subagentId: string,
    parentSessionId: string,
    agentId: string
  ): Promise<void> {
    const state: SessionAgentState = {
      current_agent: agentId,
      agent_history: [{
        agent: agentId,
        timestamp: Date.now(),
        reason: 'SubAgent initialization'
      }],
      inherited_from: parentSessionId,
      task_injected: false
    };

    await this.sessionStore.setState(subagentId, state);
    await this.sessionStore.setInheritedFrom(subagentId, parentSessionId);

    this.logger.debug('SubAgent state initialized', { subagentId, agent: agentId });
  }

  /**
   * 准备任务提示词
   */
  prepareTaskPrompt(config: SubAgentLaunchConfig, agent: AgentRole): string | null {
    this.logger.debug('Preparing task prompt', {
      agent: agent.id,
      taskType: config.task_type,
      hasCustomTask: !!config.custom_task
    });

    // 优先使用自定义任务
    if (config.custom_task) {
      return config.custom_task;
    }

    // 使用预定义模板
    if (config.task_type && agent.task_templates?.[config.task_type]) {
      const template = agent.task_templates[config.task_type];
      const params = config.task_params || {};
      return this.promptInjector.renderTemplate(template, params);
    }

    // 使用任务描述
    if (config.task_description) {
      return config.task_description;
    }

    // 没有任务
    this.logger.warn('No task specified for SubAgent', { agent: agent.id });
    return null;
  }

  /**
   * 发送任务提示词
   */
  private async sendTaskPrompt(subagentId: string, taskPrompt: string): Promise<void> {
    this.logger.info('Sending task prompt to SubAgent', { subagentId });

    try {
      await this.client.session.prompt({
        path: { id: subagentId },
        body: {
          noReply: true, // 只注入上下文，不触发 AI 响应
          parts: [{ type: 'text', text: taskPrompt }]
        }
      });

      this.logger.debug('Task prompt sent successfully', { subagentId });
    } catch (error) {
      this.logger.error('Failed to send task prompt', {
        subagentId,
        error: (error as Error).message
      });
      throw error;
    }
  }

  /**
   * 处理从 metadata 恢复 SubAgent 配置
   */
  async handleSubAgentCreation(subagentId: string, parentSessionId: string, metadata: any): Promise<void> {
    if (!metadata?.agentRoleConfig) {
      this.logger.debug('No agent role config in metadata, skipping SubAgent handling');
      return;
    }

    const config = metadata.agentRoleConfig as SubAgentLaunchConfig;
    this.logger.info('Handling SubAgent creation from metadata', {
      subagentId,
      config
    });

    // 确定目标 Agent
    const targetAgentId = await this.selectAgent(parentSessionId, config);
    const targetAgent = this.agentRegistry.get(targetAgentId);

    if (!targetAgent) {
      this.logger.error('Target agent not found for SubAgent', { targetAgentId });
      return;
    }

    // 初始化状态
    await this.initializeSubAgent(subagentId, parentSessionId, targetAgentId);

    // 发送任务
    const taskPrompt = this.prepareTaskPrompt(config, targetAgent);
    if (taskPrompt) {
      await this.sendTaskPrompt(subagentId, taskPrompt);
      await this.sessionStore.markTaskInjected(subagentId);
    }
  }
}

/**
 * 创建 SubAgent 启动器
 */
export function createSubAgentLauncher(
  client: any,
  agentRegistry: AgentRegistry,
  sessionStore: SessionStore,
  promptInjector: PromptInjector,
  logger: Logger
): SubAgentLauncher {
  return new SubAgentLauncher(client, agentRegistry, sessionStore, promptInjector, logger);
}
