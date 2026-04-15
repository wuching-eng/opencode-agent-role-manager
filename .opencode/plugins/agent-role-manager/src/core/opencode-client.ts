/**
 * OpenCode Client 封装层
 * 提供类型安全的 OpenCode SDK 访问
 */

import { Logger } from '../logger';

export interface Session {
  id: string;
  parentId?: string;
  title?: string;
  metadata?: Record<string, any>;
  messages?: any[];
}

export interface SessionCreateOptions {
  title?: string;
  parentId?: string;
  metadata?: Record<string, any>;
}

export interface SessionUpdateOptions {
  metadata?: Record<string, any>;
  title?: string;
}

export interface MessagePart {
  type: 'text';
  text: string;
}

export interface PromptOptions {
  noReply?: boolean;
  parts: MessagePart[];
}

export class OpenCodeClient {
  private client: any;
  private logger: Logger;

  constructor(client: any, logger: Logger) {
    this.client = client;
    this.logger = logger;
  }

  /**
   * 检查客户端是否可用
   */
  isAvailable(): boolean {
    return !!this.client;
  }

  /**
   * 获取 Session 信息
   */
  async getSession(sessionId: string): Promise<Session | null> {
    try {
      this.logger.debug('Getting session', { sessionId });
      const result = await this.client.session.get({
        path: { id: sessionId }
      });
      return result.data || null;
    } catch (error) {
      this.logger.error('Failed to get session', { sessionId, error: (error as Error).message });
      return null;
    }
  }

  /**
   * 创建 Session
   */
  async createSession(options: SessionCreateOptions): Promise<Session> {
    try {
      this.logger.info('Creating session', { title: options.title, parentId: options.parentId });
      
      const result = await this.client.session.create({
        body: {
          title: options.title,
          parentId: options.parentId,
          metadata: options.metadata || {}
        }
      });

      this.logger.info('Session created', { sessionId: result.data.id });
      return result.data;
    } catch (error) {
      this.logger.error('Failed to create session', { error: (error as Error).message });
      throw error;
    }
  }

  /**
   * 更新 Session
   */
  async updateSession(sessionId: string, options: SessionUpdateOptions): Promise<Session> {
    try {
      this.logger.debug('Updating session', { sessionId });
      
      const result = await this.client.session.update({
        path: { id: sessionId },
        body: options
      });

      return result.data;
    } catch (error) {
      this.logger.error('Failed to update session', { sessionId, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * 发送提示词到 Session（阻塞等待响应）
   */
  async prompt(sessionId: string, options: PromptOptions): Promise<void> {
    try {
      this.logger.debug('Sending prompt', { 
        sessionId, 
        noReply: options.noReply,
        contentLength: options.parts[0]?.text?.length 
      });

      await this.client.session.prompt({
        path: { id: sessionId },
        body: {
          noReply: options.noReply,
          parts: options.parts
        }
      });
    } catch (error) {
      this.logger.error('Failed to send prompt', { sessionId, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * 异步发送提示词到 Session（立即返回，不等待响应）
   */
  async promptAsync(sessionId: string, options: PromptOptions): Promise<void> {
    try {
      this.logger.debug('Sending async prompt', { 
        sessionId, 
        noReply: options.noReply,
        contentLength: options.parts[0]?.text?.length 
      });

      await this.client.session.promptAsync({
        path: { id: sessionId },
        body: {
          noReply: options.noReply,
          parts: options.parts
        }
      });
    } catch (error) {
      this.logger.error('Failed to send async prompt', { sessionId, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * 获取 Session 的消息历史
   */
  async getMessages(sessionId: string, limit = 10): Promise<any[]> {
    try {
      this.logger.debug('Getting session messages', { sessionId, limit });

      const result = await this.client.session.messages({
        path: { id: sessionId },
        query: { limit }
      });

      return result.data || [];
    } catch (error) {
      this.logger.error('Failed to get messages', { sessionId, error: (error as Error).message });
      return [];
    }
  }

  /**
   * 记录日志到 OpenCode
   */
  async log(level: string, message: string, extra?: any): Promise<void> {
    try {
      if (this.client?.app?.log) {
        await this.client.app.log({
          body: {
            service: 'agent-role-manager',
            level,
            message,
            extra
          }
        });
      }
    } catch (error) {
      // 日志失败不影响主功能
      console.error('[OpenCodeClient] Failed to log:', error);
    }
  }
}

/**
 * 创建 OpenCode 客户端实例
 */
export function createOpenCodeClient(client: any, logger: Logger): OpenCodeClient {
  return new OpenCodeClient(client, logger);
}
