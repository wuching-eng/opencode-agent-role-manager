/**
 * Session 存储模块
 * 存储和管理 Session 的 Agent 状态
 */

import { SessionAgentState } from './types';
import { Logger } from './logger';

export class SessionStore {
  private client: any;
  private logger: Logger;

  constructor(client: any, logger: Logger) {
    this.client = client;
    this.logger = logger;
  }

  /**
   * 获取 Session 状态
   */
  async getState(sessionId: string): Promise<SessionAgentState | undefined> {
    try {
      this.logger.debug('Getting session state', { sessionId });
      
      const session = await this.client.session.get({
        path: { id: sessionId }
      });

      if (!session.data?.metadata?.agentRoleState) {
        this.logger.debug('No agent state found for session', { sessionId });
        return undefined;
      }

      return session.data.metadata.agentRoleState as SessionAgentState;
    } catch (error) {
      this.logger.error('Failed to get session state', { 
        sessionId, 
        error: (error as Error).message 
      });
      return undefined;
    }
  }

  /**
   * 设置 Session 状态
   */
  async setState(sessionId: string, state: SessionAgentState): Promise<void> {
    try {
      this.logger.debug('Setting session state', { 
        sessionId, 
        agent: state.current_agent 
      });

      await this.client.session.update({
        path: { id: sessionId },
        body: {
          metadata: {
            agentRoleState: state
          }
        }
      });

      this.logger.debug('Session state set successfully', { sessionId });
    } catch (error) {
      this.logger.error('Failed to set session state', { 
        sessionId, 
        error: (error as Error).message 
      });
      throw error;
    }
  }

  /**
   * 获取当前 Agent
   */
  async getAgent(sessionId: string): Promise<string | undefined> {
    const state = await this.getState(sessionId);
    return state?.current_agent;
  }

  /**
   * 设置当前 Agent
   */
  async setAgent(sessionId: string, agentId: string, reason?: string): Promise<void> {
    const state = await this.getState(sessionId) || {
      current_agent: agentId,
      agent_history: []
    };

    // 记录历史
    state.agent_history.push({
      agent: agentId,
      timestamp: Date.now(),
      reason
    });

    state.current_agent = agentId;

    await this.setState(sessionId, state);

    this.logger.info('Agent switched', { sessionId, agent: agentId, reason });
  }

  /**
   * 获取 Agent 切换历史
   */
  async getHistory(sessionId: string): Promise<Array<{ agent: string; timestamp: number; reason?: string }>> {
    const state = await this.getState(sessionId);
    return state?.agent_history || [];
  }

  /**
   * 标记任务已注入
   */
  async markTaskInjected(sessionId: string): Promise<void> {
    const state = await this.getState(sessionId);
    if (state) {
      state.task_injected = true;
      await this.setState(sessionId, state);
      this.logger.debug('Task marked as injected', { sessionId });
    }
  }

  /**
   * 检查任务是否已注入
   */
  async isTaskInjected(sessionId: string): Promise<boolean> {
    const state = await this.getState(sessionId);
    return state?.task_injected || false;
  }

  /**
   * 设置继承关系
   */
  async setInheritedFrom(sessionId: string, parentSessionId: string): Promise<void> {
    const state = await this.getState(sessionId) || {
      current_agent: '',
      agent_history: []
    };

    state.inherited_from = parentSessionId;
    await this.setState(sessionId, state);

    this.logger.debug('Inheritance set', { sessionId, parentSessionId });
  }

  /**
   * 清理 Session 状态
   */
  async clear(sessionId: string): Promise<void> {
    try {
      await this.client.session.update({
        path: { id: sessionId },
        body: {
          metadata: {
            agentRoleState: undefined
          }
        }
      });

      this.logger.debug('Session state cleared', { sessionId });
    } catch (error) {
      this.logger.error('Failed to clear session state', { 
        sessionId, 
        error: (error as Error).message 
      });
    }
  }
}

/**
 * 创建 Session 存储
 */
export function createSessionStore(client: any, logger: Logger): SessionStore {
  return new SessionStore(client, logger);
}
