/**
 * Session Monitor
 * 监控和记录所有Session的活动，包括消息、工具调用等
 */

import { Logger } from '../logger';

export interface SessionActivity {
  sessionId: string;
  createdAt: number;
  messages: SessionMessage[];
  toolCalls: ToolCallRecord[];
  metadata?: any;
}

export interface SessionMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface ToolCallRecord {
  toolName: string;
  args: any;
  result?: any;
  timestamp: number;
  duration?: number;
}

export class SessionMonitor {
  private sessions: Map<string, SessionActivity> = new Map();
  private maxSessions = 100;
  private maxMessagesPerSession = 50;
  private maxToolCallsPerSession = 50;

  constructor(private logger: Logger) {}

  recordSessionCreated(sessionId: string, metadata?: any): void {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        sessionId,
        createdAt: Date.now(),
        messages: [],
        toolCalls: [],
        metadata
      });
      this.logger.debug('Session monitor: created', { sessionId });
    }
    this.cleanupOldSessions();
  }

  recordMessage(sessionId: string, role: 'user' | 'assistant' | 'system', content: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      // Auto-create if not exists
      this.recordSessionCreated(sessionId);
    }
    const updatedSession = this.sessions.get(sessionId)!;
    updatedSession.messages.push({
      role,
      content: content.substring(0, 500), // Truncate long content
      timestamp: Date.now()
    });
    if (updatedSession.messages.length > this.maxMessagesPerSession) {
      updatedSession.messages.shift();
    }
    this.logger.debug('Session monitor: message', { sessionId, role, contentLength: content.length });
  }

  recordToolCallStart(sessionId: string, toolName: string, args: any): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      this.recordSessionCreated(sessionId);
    }
    const updatedSession = this.sessions.get(sessionId)!;
    updatedSession.toolCalls.push({
      toolName,
      args,
      timestamp: Date.now()
    });
    if (updatedSession.toolCalls.length > this.maxToolCallsPerSession) {
      updatedSession.toolCalls.shift();
    }
    this.logger.debug('Session monitor: tool start', { sessionId, toolName });
  }

  recordToolCallEnd(sessionId: string, toolName: string, result: any, duration?: number): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    const call = session.toolCalls.find(
      c => c.toolName === toolName && !c.duration && Math.abs(c.timestamp - Date.now()) < 300000
    );
    if (call) {
      call.result = typeof result === 'string' ? result.substring(0, 500) : result;
      call.duration = duration;
    }
    this.logger.debug('Session monitor: tool end', { sessionId, toolName, duration });
  }

  recordSessionDeleted(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.messages.push({
        role: 'system',
        content: '[Session deleted]',
        timestamp: Date.now()
      });
    }
    this.logger.debug('Session monitor: deleted', { sessionId });
  }

  getSession(sessionId: string): SessionActivity | null {
    return this.sessions.get(sessionId) || null;
  }

  getAllSessions(): SessionActivity[] {
    return Array.from(this.sessions.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    );
  }

  getRecentSessions(limit = 10): SessionActivity[] {
    return this.getAllSessions().slice(0, limit);
  }

  getActiveSessions(timeoutMs = 300000): SessionActivity[] {
    const now = Date.now();
    return this.getAllSessions().filter(s => {
      const lastActivity = this.getLastActivityTime(s);
      return now - lastActivity < timeoutMs;
    });
  }

  clear(): void {
    this.sessions.clear();
    this.logger.info('Session monitor cleared');
  }

  private getLastActivityTime(session: SessionActivity): number {
    const lastMessage = session.messages[session.messages.length - 1]?.timestamp || 0;
    const lastTool = session.toolCalls[session.toolCalls.length - 1]?.timestamp || 0;
    return Math.max(session.createdAt, lastMessage, lastTool);
  }

  private cleanupOldSessions(): void {
    if (this.sessions.size <= this.maxSessions) return;
    const sorted = this.getAllSessions();
    const toRemove = sorted.slice(this.maxSessions);
    for (const s of toRemove) {
      this.sessions.delete(s.sessionId);
    }
  }
}

export function createSessionMonitor(logger: Logger): SessionMonitor {
  return new SessionMonitor(logger);
}
