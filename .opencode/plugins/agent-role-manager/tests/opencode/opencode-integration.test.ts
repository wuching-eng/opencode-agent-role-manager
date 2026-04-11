/**
 * OpenCode 集成测试
 * 验证插件可以在实际的 OpenCode 环境中工作
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { AgentRolePlugin } from '../../index';
import { createMockClient, createMockLogger } from '../mocks';

describe('OpenCode Integration Tests', () => {
  let plugin: any;
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let hooks: any;

  beforeAll(async () => {
    client = createMockClient();
    logger = createMockLogger();

    // 模拟 OpenCode 插件上下文
    const ctx = {
      project: { name: 'test-project', path: '/test' },
      client: client as any,
      $: async (strings: any, ...values: any[]) => {
        // 模拟 Bun Shell
        return { stdout: 'mock-output', exitCode: 0 };
      },
      directory: '/home/wuching/project/test',
      worktree: '/home/wuching/project/test',
      log: (level: string, module: string, message: string, data?: any) => {
        logger[level](`[${module}] ${message}`, data);
      }
    };

    // 初始化插件
    plugin = await AgentRolePlugin(ctx);
    hooks = plugin;
  });

  beforeEach(() => {
    client._clearSessions();
    logger._clearLogs();
  });

  describe('Plugin Initialization', () => {
    it('should export required hooks', () => {
      // OpenCode 使用冒号格式的事件名称
      expect(hooks).toHaveProperty('session:created');
      expect(hooks).toHaveProperty('message:updated');
      expect(hooks).toHaveProperty('session:deleted');
      expect(hooks).toHaveProperty('tool');
    });

    it('should have tools registered', () => {
      expect(hooks.tool).toHaveProperty('spawn_subagent');
      expect(hooks.tool).toHaveProperty('switch_agent');
      expect(hooks.tool).toHaveProperty('get_current_agent');
      expect(hooks.tool).toHaveProperty('list_agents');
    });

    it('should initialize without errors', () => {
      const infoLogs = logger._getLogs().filter((l: any) => l.level === 'info');
      const initLog = infoLogs.find((l: any) => 
        l.msg.includes('Agent Role Manager Plugin initializing')
      );
      expect(initLog).toBeDefined();
    });
  });

  describe('Session Lifecycle in OpenCode', () => {
    it('should handle session:created event', async () => {
      const input = {
        sessionId: 'test-session-1',
        id: 'test-session-1'
      };
      const output = {};

      await hooks['session:created'](input, output);

      const session = client._getSession('test-session-1');
      expect(session).toBeDefined();
      expect(session.metadata?.agentRoleState?.current_agent).toBe('default');
    });

    it('should handle subagent creation with metadata', async () => {
      // First create parent session
      await hooks['session:created'](
        { sessionId: 'parent-session', id: 'parent-session' },
        {}
      );

      // Switch parent to specific agent
      await hooks.tool.switch_agent.execute(
        { agent: 'frontend' },
        { sessionId: 'parent-session' }
      );

      // Create subagent
      const input = {
        sessionId: 'child-session',
        id: 'child-session',
        parentSessionId: 'parent-session',
        metadata: {
          agentRoleConfig: {
            target_agent: 'backend',
            task_description: 'Create API endpoint'
          }
        }
      };
      const output = {};

      await hooks['session:created'](input, output);

      const subagent = client._getSession('child-session');
      expect(subagent).toBeDefined();
      expect(subagent.parentId).toBe('parent-session');
      
      // Should use specified role, not inherit
      expect(subagent.metadata?.agentRoleState?.current_agent).toBe('backend');
      
      // Should have task injected
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toBe('Create API endpoint');
    });

    it('should handle message:updated with system prompt injection', async () => {
      // Create and setup session
      await hooks['session:created'](
        { sessionId: 'msg-session', id: 'msg-session' },
        {}
      );

      const input = {
        sessionId: 'msg-session',
        message: {
          role: 'user',
          content: 'Hello, help me with React'
        }
      };
      const output = {
        context: [],
        message: { content: 'Hello, help me with React' }
      };

      await hooks['message:updated'](input, output);

      // Should inject system prompt
      expect(output.context).toHaveLength(1);
      expect(output.context[0].role).toBe('system');
      expect(output.context[0].content).toContain('通用助手');
    });

    it('should handle agent switch command in message', async () => {
      await hooks['session:created'](
        { sessionId: 'switch-session', id: 'switch-session' },
        {}
      );

      const input = {
        sessionId: 'switch-session',
        message: {
          role: 'user',
          content: '@frontend Create a button component'
        }
      };
      const output = {
        context: [],
        message: { content: '@frontend Create a button component' }
      };

      await hooks['message:updated'](input, output);

      // Should switch agent
      const session = client._getSession('switch-session');
      expect(session.metadata?.agentRoleState?.current_agent).toBe('frontend');

      // Should clean message
      expect(output.message.content).toBe('Create a button component');

      // Should inject new agent prompt
      expect(output.context).toHaveLength(1);
      expect(output.context[0].content).toContain('前端开发');
    });

    it('should handle session:deleted cleanup', async () => {
      // Create session
      await hooks['session:created'](
        { sessionId: 'delete-session', id: 'delete-session' },
        {}
      );

      // Verify it exists
      let session = client._getSession('delete-session');
      expect(session).toBeDefined();

      // Delete session
      await hooks['session:deleted'](
        { sessionId: 'delete-session', id: 'delete-session' },
        {}
      );

      // Verify cleanup
      session = client._getSession('delete-session');
      expect(session.metadata?.agentRoleState).toBeUndefined();
    });
  });

  describe('Tool Execution in OpenCode', () => {
    beforeEach(async () => {
      // Create a parent session for each test
      await hooks['session:created'](
        { sessionId: 'tool-test-session', id: 'tool-test-session' },
        {}
      );
    });

    it('should execute switch_agent tool', async () => {
      const result = await hooks.tool.switch_agent.execute(
        { agent: 'frontend', reason: 'UI work' },
        { sessionId: 'tool-test-session' }
      );

      expect(result.success).toBe(true);
      expect(result.agent).toBe('frontend');

      const session = client._getSession('tool-test-session');
      expect(session.metadata?.agentRoleState?.current_agent).toBe('frontend');
    });

    it('should execute spawn_subagent tool', async () => {
      const result = await hooks.tool.spawn_subagent.execute(
        {
          agent_role: 'code-reviewer',
          task_description: 'Review this code'
        },
        { sessionId: 'tool-test-session' }
      );

      expect(result.success).toBe(true);
      expect(result.subagent_id).toBeDefined();

      const subagent = client._getSession(result.subagent_id);
      expect(subagent.parentId).toBe('tool-test-session');
      expect(subagent.messages[0].content).toBe('Review this code');
    });

    it('should execute get_current_agent tool', async () => {
      // First switch to frontend
      await hooks.tool.switch_agent.execute(
        { agent: 'frontend' },
        { sessionId: 'tool-test-session' }
      );

      const result = await hooks.tool.get_current_agent.execute(
        {},
        { sessionId: 'tool-test-session' }
      );

      expect(result.success).toBe(true);
      expect(result.id).toBe('frontend');
      expect(result.name).toBe('前端开发');
      expect(result.skills).toContain('react');
    });

    it('should execute list_agents tool', async () => {
      const result = await hooks.tool.list_agents.execute({}, {});

      expect(result.success).toBe(true);
      expect(result.count).toBeGreaterThan(0);
      expect(result.agents.length).toBeGreaterThan(0);

      const agentIds = result.agents.map((a: any) => a.id);
      expect(agentIds).toContain('default');
    });
  });

  describe('Error Handling in OpenCode', () => {
    it('should handle invalid agent switch gracefully', async () => {
      await hooks['session:created'](
        { sessionId: 'error-session', id: 'error-session' },
        {}
      );

      const result = await hooks.tool.switch_agent.execute(
        { agent: 'nonexistent-agent' },
        { sessionId: 'error-session' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('不存在');

      // Session should still have default agent
      const session = client._getSession('error-session');
      expect(session.metadata?.agentRoleState?.current_agent).toBe('default');
    });

    it('should handle invalid agent in message command', async () => {
      await hooks['session:created'](
        { sessionId: 'invalid-cmd-session', id: 'invalid-cmd-session' },
        {}
      );

      const input = {
        sessionId: 'invalid-cmd-session',
        message: {
          role: 'user',
          content: '@nonexistent Do something'
        }
      };
      const output = {
        context: [],
        message: { content: '@nonexistent Do something' }
      };

      // Should not throw
      await expect(hooks['message:updated'](input, output)).resolves.not.toThrow();

      // Should log warning
      const warnLogs = logger._getLogs().filter((l: any) => l.level === 'warn');
      expect(warnLogs.length).toBeGreaterThan(0);

      // Agent should remain default
      const session = client._getSession('invalid-cmd-session');
      expect(session.metadata?.agentRoleState?.current_agent).toBe('default');
    });

    it('should return empty hooks if initialization fails', async () => {
      // Create plugin with invalid context to force failure
      const invalidCtx = {
        project: null,
        client: null,
        $: null,
        directory: '/nonexistent',
        worktree: '/nonexistent',
        log: () => {}
      };

      const failedPlugin = await AgentRolePlugin(invalidCtx);

      // Should return empty object on failure
      expect(Object.keys(failedPlugin)).toHaveLength(0);
    });
  });

  describe('OpenCode Event Flow', () => {
    it('should handle complete workflow: session -> message -> subagent -> delete', async () => {
      const workflowLogger: any[] = [];

      // 1. Session created
      await hooks['session:created'](
        { sessionId: 'workflow-session', id: 'workflow-session' },
        {}
      );
      workflowLogger.push('session-created');

      // 2. User switches agent
      await hooks['message:updated'](
        {
          sessionId: 'workflow-session',
          message: { role: 'user', content: '@frontend Help me' }
        },
        { context: [], message: { content: '@frontend Help me' } }
      );
      workflowLogger.push('agent-switched');

      // 3. User sends message (prompt injected)
      await hooks['message:updated'](
        {
          sessionId: 'workflow-session',
          message: { role: 'user', content: 'Create a form' }
        },
        { context: [], message: { content: 'Create a form' } }
      );
      workflowLogger.push('message-processed');

      // 4. Spawn subagent
      await hooks.tool.spawn_subagent.execute(
        {
          agent_role: 'code-reviewer',
          task_description: 'Review the form'
        },
        { sessionId: 'workflow-session' }
      );
      workflowLogger.push('subagent-spawned');

      // 5. Delete session
      await hooks['session:deleted'](
        { sessionId: 'workflow-session', id: 'workflow-session' },
        {}
      );
      workflowLogger.push('session-deleted');

      // Verify workflow completed
      expect(workflowLogger).toEqual([
        'session-created',
        'agent-switched',
        'message-processed',
        'subagent-spawned',
        'session-deleted'
      ]);
    });
  });
});