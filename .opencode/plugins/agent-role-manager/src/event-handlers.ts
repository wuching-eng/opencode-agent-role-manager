/**
 * 事件处理器模块
 * 处理 OpenCode 的各种事件
 */

import { AgentRegistry } from './agent-registry';
import { SessionStore } from './session-store';
import { PromptInjector } from './prompts/prompt-injector';
import { SubAgentLauncher } from './subagent-launcher';
import { Logger } from './logger';

export class EventHandlers {
  private defaultAgentId: string;
  private agentRegistry: AgentRegistry;
  private sessionStore: SessionStore;
  private promptInjector: PromptInjector;
  private subAgentLauncher: SubAgentLauncher;
  private logger: Logger;

  constructor(
    defaultAgentId: string,
    agentRegistry: AgentRegistry,
    sessionStore: SessionStore,
    promptInjector: PromptInjector,
    subAgentLauncher: SubAgentLauncher,
    logger: Logger
  ) {
    this.defaultAgentId = defaultAgentId;
    this.agentRegistry = agentRegistry;
    this.sessionStore = sessionStore;
    this.promptInjector = promptInjector;
    this.subAgentLauncher = subAgentLauncher;
    this.logger = logger;
  }

  /**
   * 处理 session.created 事件
   */
  async handleSessionCreated(input: any, output: any): Promise<void> {
    const sessionId = input.sessionId || input.id;
    const parentSessionId = input.parentSessionId;
    const metadata = input.metadata || {};

    this.logger.info('Handling session.created', {
      sessionId,
      isSubAgent: !!parentSessionId
    });

    try {
      if (parentSessionId) {
        // 这是 SubAgent
        this.logger.info('Initializing SubAgent', {
          sessionId,
          parentSessionId
        });

        await this.subAgentLauncher.handleSubAgentCreation(
          sessionId,
          parentSessionId,
          metadata
        );
      } else {
        // 这是普通 Session，设置为默认 Agent
        this.logger.info('Initializing regular session', {
          sessionId,
          defaultAgent: this.defaultAgentId
        });

        await this.sessionStore.setAgent(
          sessionId,
          this.defaultAgentId,
          'Session initialization'
        );
      }

      this.logger.debug('Session initialization completed', { sessionId });
    } catch (error) {
      this.logger.error('Failed to handle session.created', {
        sessionId,
        error: (error as Error).message
      });
    }
  }

  /**
   * 处理 message.updated 事件
   */
  async handleMessageUpdated(input: any, output: any): Promise<void> {
    const sessionId = input.sessionId;
    const message = input.message || {};
    const content = message.content || '';

    this.logger.debug('Handling message.updated', {
      sessionId,
      messageType: message.role
    });

    try {
      // 检查是否是用户消息
      if (message.role !== 'user') {
        return;
      }

      // 检查是否包含 Agent 切换指令
      const switchMatch = this.promptInjector.extractAgentSwitch(content);
      if (switchMatch) {
        this.logger.info('Detected agent switch command', {
          sessionId,
          agent: switchMatch.agent
        });

        // 验证 Agent 是否存在
        if (!this.agentRegistry.has(switchMatch.agent)) {
          this.logger.warn('Unknown agent in switch command', {
            agent: switchMatch.agent,
            available: this.agentRegistry.getAll().map(a => a.id)
          });
          // 不阻止消息处理，只是记录警告
        } else {
          // 切换 Agent
          await this.sessionStore.setAgent(
            sessionId,
            switchMatch.agent,
            'User command'
          );

          // 更新消息内容（移除切换指令）
          if (output.message) {
            output.message.content = switchMatch.cleanedContent;
          }

          this.logger.info('Agent switched by user command', {
            sessionId,
            agent: switchMatch.agent
          });
        }
      }

      // 获取当前 Agent 并注入系统提示词
      const currentAgentId = await this.sessionStore.getAgent(sessionId);
      if (currentAgentId) {
        const agent = this.agentRegistry.get(currentAgentId);
        if (agent) {
          // 注入系统提示词到上下文
          if (output.context) {
            output.context = this.promptInjector.inject(output.context, agent);
            this.logger.debug('System prompt injected', {
              sessionId,
              agent: currentAgentId
            });
          }
        }
      }
    } catch (error) {
      this.logger.error('Failed to handle message.updated', {
        sessionId,
        error: (error as Error).message
      });
    }
  }

  /**
   * 处理 session.deleted 事件
   */
  async handleSessionDeleted(input: any, output: any): Promise<void> {
    const sessionId = input.sessionId || input.id;

    this.logger.info('Handling session.deleted', { sessionId });

    try {
      await this.sessionStore.clear(sessionId);
      this.logger.debug('Session state cleared', { sessionId });
    } catch (error) {
      this.logger.error('Failed to handle session.deleted', {
        sessionId,
        error: (error as Error).message
      });
    }
  }
}

/**
 * 创建事件处理器
 */
export function createEventHandlers(
  defaultAgentId: string,
  agentRegistry: AgentRegistry,
  sessionStore: SessionStore,
  promptInjector: PromptInjector,
  subAgentLauncher: SubAgentLauncher,
  logger: Logger
): EventHandlers {
  return new EventHandlers(
    defaultAgentId,
    agentRegistry,
    sessionStore,
    promptInjector,
    subAgentLauncher,
    logger
  );
}
