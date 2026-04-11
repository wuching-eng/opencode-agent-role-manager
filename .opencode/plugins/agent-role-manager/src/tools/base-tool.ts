/**
 * 工具基类
 * 所有工具的基础接口和实现
 */

import { z } from 'zod';

export interface ToolContext {
  sessionId: string;
  sessionID?: string;
  messageId?: string;
  callId?: string;
  metadata?: any;
  directory?: string;
  worktree?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: z.ZodTypeAny;
  execute: (args: any, context: ToolContext) => Promise<any>;
}

export abstract class BaseTool implements ToolDefinition {
  abstract name: string;
  abstract description: string;
  abstract parameters: z.ZodTypeAny;

  /**
   * 执行工具
   */
  abstract execute(args: any, context: ToolContext): Promise<any>;

  /**
   * 获取工具定义
   */
  getDefinition(): ToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      execute: this.execute.bind(this)
    };
  }

  /**
   * 验证参数
   */
  protected validateArgs(args: any): any {
    try {
      return this.parameters.parse(args);
    } catch (error) {
      throw new Error(`参数验证失败: ${(error as Error).message}`);
    }
  }

  /**
   * 获取 Session ID（兼容不同命名）
   */
  protected getSessionId(context: ToolContext): string {
    return context.sessionId || context.sessionID || 'unknown';
  }
}
