/**
 * Session 管理器
 * 管理 Session 的状态、生命周期和 Agent 角色
 */

import { OpenCodeClient, Session } from './opencode-client';
import { Logger } from '../logger';

export interface SessionAgentState {
  current_agent: string;
  agent_history: Array<{
    agent: string;
    timestamp: number;
    reason?: string;
  }>;
  inherited_from?: string;
  overrides?: {
    system_prompt?: string;
    skills?: string[];
  };
  task_injected?: boolean;
  context_ref?: string;
}

export class SessionManager {
  private client: OpenCodeClient;
  private logger: Logger;
  private cache: Map<string, SessionAgentState> = new Map();

  constructor(client: OpenCodeClient, logger: Logger) {
    this.client = client;
    this.logger = logger;
  }

  /**
   * 获取 Session 的 Agent 状态
   */
  async getState(sessionId: string): Promise<SessionAgentState | null> {
    // 先检查缓存
    if (this.cache.has(sessionId)) {
      return this.cache.get(sessionId)!;
    }

    // 从 OpenCode 获取
    try {
      const session = await this.client.getSession(sessionId);
      if (session?.metadata?.agentRoleState) {
        const state = session.metadata.agentRoleState as SessionAgentState;
        this.cache.set(sessionId, state);
        return state;
      }
    } catch (error) {
      this.logger.error('Failed to get session state', { sessionId, error: (error as Error).message });
    }

    return null;
  }

  /**
   * 设置 Session 的 Agent 状态
   */
  async setState(sessionId: string, state: SessionAgentState): Promise<void> {
    try {
      this.logger.debug('Setting session state', { sessionId, agent: state.current_agent });

      // 更新缓存
      this.cache.set(sessionId, state);

      // 持久化到 OpenCode
      await this.client.updateSession(sessionId, {
        metadata: {
          agentRoleState: state
        }
      });
    } catch (error) {
      this.logger.error('Failed to set session state', { sessionId, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * 获取当前 Agent
   */
  async getCurrentAgent(sessionId: string): Promise<string | null> {
    const state = await this.getState(sessionId);
    return state?.current_agent || null;
  }

  /**
   * 设置当前 Agent
   */
  async setCurrentAgent(
    sessionId: string, 
    agentId: string, 
    reason?: string
  ): Promise<void> {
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
   * 获取继承来源
   */
  async getInheritedFrom(sessionId: string): Promise<string | null> {
    const state = await this.getState(sessionId);
    return state?.inherited_from || null;
  }

  /**
   * 获取 Agent 切换历史
   */
  async getAgentHistory(sessionId: string): Promise<Array<{agent: string; timestamp: number; reason?: string}>> {
    const state = await this.getState(sessionId);
    return state?.agent_history || [];
  }

  /**
   * 清理 Session 状态
   */
  async clearState(sessionId: string): Promise<void> {
    try {
      this.cache.delete(sessionId);
      await this.client.updateSession(sessionId, {
        metadata: {
          agentRoleState: undefined
        }
      });
      this.logger.debug('Session state cleared', { sessionId });
    } catch (error) {
      this.logger.error('Failed to clear session state', { sessionId, error: (error as Error).message });
    }
  }

  /**
   * 创建 SubAgent
   */
  async createSubAgent(
    parentSessionId: string,
    title: string,
    metadata?: Record<string, any>
  ): Promise<Session> {
    return this.client.createSession({
      title,
      parentId: parentSessionId,
      metadata
    });
  }
}

/**
 * 创建 Session 管理器实例
 */
export function createSessionManager(client: OpenCodeClient, logger: Logger): SessionManager {
  return new SessionManager(client, logger);
}