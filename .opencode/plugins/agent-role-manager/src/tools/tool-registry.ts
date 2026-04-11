/**
 * 工具注册表
 * 管理和注册所有可用工具
 */

import { BaseTool, ToolDefinition } from './base-tool';
import { Logger } from '../logger';

export class ToolRegistry {
  private tools: Map<string, BaseTool> = new Map();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * 注册工具
   */
  register(tool: BaseTool): void {
    this.tools.set(tool.name, tool);
    this.logger.info('Tool registered', { name: tool.name });
  }

  /**
   * 批量注册工具
   */
  registerMany(tools: BaseTool[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  /**
   * 获取工具
   */
  get(name: string): BaseTool | undefined {
    return this.tools.get(name);
  }

  /**
   * 检查工具是否存在
   */
  has(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * 获取所有工具
   */
  getAll(): BaseTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * 获取工具数量
   */
  size(): number {
    return this.tools.size;
  }

  /**
   * 注销工具
   */
  unregister(name: string): void {
    if (this.tools.delete(name)) {
      this.logger.info('Tool unregistered', { name });
    }
  }

  /**
   * 获取 OpenCode 格式的工具定义
   */
  getToolDefinitions(): Record<string, ToolDefinition> {
    const definitions: Record<string, ToolDefinition> = {};

    for (const [name, tool] of this.tools) {
      definitions[name] = tool.getDefinition();
    }

    return definitions;
  }

  /**
   * 列出所有工具名称
   */
  listToolNames(): string[] {
    return Array.from(this.tools.keys());
  }

  /**
   * 清空所有工具
   */
  clear(): void {
    this.tools.clear();
    this.logger.info('All tools cleared');
  }
}

/**
 * 创建工具注册表实例
 */
export function createToolRegistry(logger: Logger): ToolRegistry {
  return new ToolRegistry(logger);
}
