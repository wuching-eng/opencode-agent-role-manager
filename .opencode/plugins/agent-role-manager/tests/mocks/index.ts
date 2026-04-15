/**
 * Mock 工具
 * 用于测试时模拟 OpenCode SDK 和其他依赖
 */

import { vi } from 'vitest';

// 创建 Mock Client
export function createMockClient() {
  const sessions = new Map();
  
  return {
    session: {
      get: vi.fn(async ({ path }: { path: { id: string } }) => {
        const session = sessions.get(path.id);
        return {
          data: session || {
            id: path.id,
            metadata: {}
          }
        };
      }),
      
      create: vi.fn(async ({ body }: { body: any }) => {
        const id = `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const session = {
          id,
          ...body,
          metadata: body.metadata || {}
        };
        sessions.set(id, session);
        return { data: session };
      }),
      
      update: vi.fn(async ({ path, body }: { path: { id: string }; body: any }) => {
        const session = sessions.get(path.id) || { id: path.id };
        const updated = {
          ...session,
          ...body,
          metadata: {
            ...session.metadata,
            ...body.metadata
          }
        };
        sessions.set(path.id, updated);
        return { data: updated };
      }),
      
      prompt: vi.fn(async ({ path, body }: { path: { id: string }; body: any }) => {
        const session = sessions.get(path.id);
        if (!session.messages) session.messages = [];
        session.messages.push({
          role: 'user',
          content: body.parts?.[0]?.text || '',
          noReply: body.noReply
        });
        return { data: { success: true } };
      }),

      promptAsync: vi.fn(async ({ path, body }: { path: { id: string }; body: any }) => {
        const session = sessions.get(path.id);
        if (!session.messages) session.messages = [];
        session.messages.push({
          role: 'user',
          content: body.parts?.[0]?.text || '',
          noReply: body.noReply
        });
        // Simulate async - just return accepted
        return { status: 204 };
      }),

      messages: vi.fn(async ({ path, query }: { path: { id: string }; query?: { limit?: number } }) => {
        const session = sessions.get(path.id);
        const msgs = session?.messages || [];
        const limit = query?.limit || 10;
        return {
          data: msgs.slice(-limit).map((m: any, idx: number) => ({
            info: { role: m.role, id: `msg-${idx}` },
            parts: [{ type: 'text', text: m.content }]
          }))
        };
      }),
      
      delete: vi.fn(async ({ path }: { path: { id: string } }) => {
        sessions.delete(path.id);
        return { data: { success: true } };
      })
    },
    
    app: {
      log: vi.fn(async ({ body }: { body: any }) => {
        console.log('[MOCK LOG]', body);
        return { data: { success: true } };
      })
    },
    
    // 测试辅助方法
    _getSession: (id: string) => sessions.get(id),
    _clearSessions: () => sessions.clear()
  };
}

// 创建 Mock Logger
export function createMockLogger() {
  const logs: any[] = [];
  
  const logger = {
    debug: vi.fn((msg: string, data?: any) => {
      logs.push({ level: 'debug', msg, data });
    }),
    info: vi.fn((msg: string, data?: any) => {
      logs.push({ level: 'info', msg, data });
    }),
    warn: vi.fn((msg: string, data?: any) => {
      logs.push({ level: 'warn', msg, data });
    }),
    error: vi.fn((msg: string, data?: any) => {
      logs.push({ level: 'error', msg, data });
    }),
    _getLogs: () => logs,
    _clearLogs: () => logs.length = 0
  };
  
  return logger;
}

// 创建 Mock 文件系统
export function createMockFs() {
  const files = new Map();
  
  return {
    readFileSync: vi.fn((path: string, encoding?: string) => {
      const content = files.get(path);
      if (content === undefined) {
        const error = new Error(`ENOENT: no such file or directory, open '${path}'`);
        (error as any).code = 'ENOENT';
        throw error;
      }
      return encoding ? content.toString() : content;
    }),
    
    existsSync: vi.fn((path: string) => files.has(path)),
    
    writeFileSync: vi.fn((path: string, content: string | Buffer) => {
      files.set(path, content);
    }),
    
    mkdirSync: vi.fn(() => {}),
    
    // 测试辅助方法
    _setFile: (path: string, content: string) => files.set(path, content),
    _clearFiles: () => files.clear()
  };
}

// 测试用的配置 fixture
export const testConfigs = {
  basic: `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是一个通用助手"
  
  frontend:
    name: "前端开发"
    system_prompt: "你是前端开发专家"
    skills:
      - react
      - typescript
    task_templates:
      create_component: "创建组件：{name}"

plugin:
  default_agent: default
  subagent_auto_init: true
`,

  withInheritance: `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"
    skills:
      - general
  
  specialist:
    name: "专家"
    inherit_from: default
    system_prompt: "你是专家"
    skills:
      - specialized

plugin:
  default_agent: default
`,

  withCircularInheritance: `
agents:
  a:
    name: "Agent A"
    system_prompt: "我是A"
    inherit_from: b
  
  b:
    name: "Agent B"
    system_prompt: "我是B"
    inherit_from: a

plugin:
  default_agent: a
`
};

// 测试用的 Agent fixture
export const testAgents = {
  default: {
    id: 'default',
    name: '通用助手',
    system_prompt: '你是一个通用助手',
    skills: []
  },
  
  frontend: {
    id: 'frontend',
    name: '前端开发',
    system_prompt: '你是前端开发专家',
    skills: ['react', 'typescript'],
    task_templates: {
      create_component: '创建组件：{name}'
    }
  }
};

// 断言辅助函数
export function expectLog(logs: any[], level: string, messagePattern: string) {
  const found = logs.find(log => 
    log.level === level && log.msg.includes(messagePattern)
  );
  expect(found).toBeDefined();
  return found;
}

export function expectNoLog(logs: any[], level: string, messagePattern: string) {
  const found = logs.find(log => 
    log.level === level && log.msg.includes(messagePattern)
  );
  expect(found).toBeUndefined();
}