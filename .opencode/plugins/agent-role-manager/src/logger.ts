/**
 * 日志模块
 * 提供结构化的日志记录功能
 */

import { LogLevel, LogEntry } from './types';

export class Logger {
  private module: string;
  private logCallback?: (entry: LogEntry) => void;

  constructor(module: string, logCallback?: (entry: LogEntry) => void) {
    this.module = module;
    this.logCallback = logCallback;
  }

  private log(level: LogLevel, message: string, data?: any): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      module: this.module,
      message,
      data
    };

    // 如果提供了回调，使用回调（用于发送到 OpenCode 服务器）
    if (this.logCallback) {
      this.logCallback(entry);
    }

    // 同时输出到控制台
    const prefix = `[${entry.timestamp}] [${level.toUpperCase()}] [${this.module}]`;
    switch (level) {
      case LogLevel.DEBUG:
        console.debug(prefix, message, data || '');
        break;
      case LogLevel.INFO:
        console.info(prefix, message, data || '');
        break;
      case LogLevel.WARN:
        console.warn(prefix, message, data || '');
        break;
      case LogLevel.ERROR:
        console.error(prefix, message, data || '');
        break;
    }
  }

  debug(message: string, data?: any): void {
    this.log(LogLevel.DEBUG, message, data);
  }

  info(message: string, data?: any): void {
    this.log(LogLevel.INFO, message, data);
  }

  warn(message: string, data?: any): void {
    this.log(LogLevel.WARN, message, data);
  }

  error(message: string, data?: any): void {
    this.log(LogLevel.ERROR, message, data);
  }
}

// 创建日志记录器工厂
export function createLogger(module: string, logCallback?: (entry: LogEntry) => void): Logger {
  return new Logger(module, logCallback);
}
