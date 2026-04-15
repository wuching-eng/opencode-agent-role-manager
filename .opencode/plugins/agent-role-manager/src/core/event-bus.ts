/**
 * 事件总线
 * 统一管理 OpenCode 事件订阅和分发
 */

import { Logger } from '../logger';

export type EventName = 
  | 'session:created'
  | 'message:updated'
  | 'session:deleted'
  | 'session:idle'
  | 'session:status'
  | 'tool:execute:before'
  | 'tool:execute:after';

export type EventHandler = (input: any, output: any) => Promise<void> | void;

export interface EventContext {
  sessionId?: string;
  message?: any;
  context?: any[];
  metadata?: any;
}

export class EventBus {
  private handlers: Map<EventName, EventHandler[]> = new Map();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * 订阅事件
   */
  on(event: EventName, handler: EventHandler): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, []);
    }
    this.handlers.get(event)!.push(handler);
    this.logger.debug('Event handler registered', { event });
  }

  /**
   * 取消订阅
   */
  off(event: EventName, handler: EventHandler): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
        this.logger.debug('Event handler removed', { event });
      }
    }
  }

  /**
   * 触发事件
   */
  async emit(event: EventName, input: any, output: any): Promise<void> {
    const handlers = this.handlers.get(event);
    if (!handlers || handlers.length === 0) {
      return;
    }

    this.logger.debug('Event emitted', { event, handlerCount: handlers.length });

    for (const handler of handlers) {
      try {
        await handler(input, output);
      } catch (error) {
        this.logger.error('Event handler failed', { 
          event, 
          error: (error as Error).message 
        });
        // 继续执行其他处理器
      }
    }
  }

  /**
   * 获取 OpenCode 格式的钩子对象
   */
  getHooks(): Record<EventName, EventHandler> {
    const hooks: Partial<Record<EventName, EventHandler>> = {};

    for (const event of this.handlers.keys()) {
      hooks[event] = async (input: any, output: any) => {
        await this.emit(event, input, output);
      };
    }

    return hooks as Record<EventName, EventHandler>;
  }

  /**
   * 清除所有处理器
   */
  clear(): void {
    this.handlers.clear();
    this.logger.debug('All event handlers cleared');
  }
}

/**
 * 创建事件总线实例
 */
export function createEventBus(logger: Logger): EventBus {
  return new EventBus(logger);
}