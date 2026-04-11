/**
 * 集成测试 - 模块间交互
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AgentRegistry } from '../../src/agent-registry';
import { SessionStore } from '../../src/session-store';
import { PromptInjector } from '../../src/prompt-injector';
import { SubAgentLauncher } from '../../src/subagent-launcher';
import { createEventHandlers } from '../../src/event-handlers';
import { createTools } from '../../src/tools';
import { createMockClient, createMockLogger } from '../mocks';

// 完整的配置 fixture
const fullConfig = {
  agents: {
    default: {
      name: '通用助手',
      system_prompt: '你是一个通用助手',
      skills: ['general']
    },
    frontend: {
      name: '前端开发',
      system_prompt: '你是前端开发专家',
      skills: ['react', 'typescript'],
      inherit_from: 'default',
      task_templates: {
        create_component: '创建组件：{name}，类型：{type}'
      }
    },
    backend: {
      name: '后端开发',
      system_prompt: '你是后端开发专家',
      skills: ['python', 'api'],
      task_templates: {
        create_api: '创建 API：{path}'
      }
    }
  },
  plugin: {
    default_agent: 'default',
    subagent_auto_init: true
  }
};

describe('Integration Tests', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let agentRegistry: AgentRegistry;
  let sessionStore: SessionStore;
  let promptInjector: PromptInjector;
  let subAgentLauncher: SubAgentLauncher;
  let eventHandlers: ReturnType<typeof createEventHandlers>;
  let tools: ReturnType<typeof createTools>;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    agentRegistry = new AgentRegistry(logger as any);
    agentRegistry.initialize(fullConfig as any);
    sessionStore = new SessionStore(client as any, logger as any);
    promptInjector = new PromptInjector(logger as any);
    subAgentLauncher = new SubAgentLauncher(
      client as any,
      agentRegistry,
      sessionStore,
      promptInjector,
      logger as any
    );
    eventHandlers = createEventHandlers(
      'default',
      agentRegistry,
      sessionStore,
      promptInjector,
      subAgentLauncher,
      logger as any
    );
    tools = createTools(
      client as any,
      subAgentLauncher,
      agentRegistry,
      sessionStore,
      logger as any
    );

    client._clearSessions();
  });

  describe('Full Session Lifecycle', () => {
    it('should handle complete session lifecycle', async () => {
      // 1. Create session
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated(
        { sessionId },
        {}
      );

      const agent = await sessionStore.getAgent(sessionId);
      expect(agent).toBe('default');

      // 2. Send message with agent switch
      const messageOutput = {
        message: { content: '@frontend Create a button' },
        context: []
      };
      await eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: '@frontend Create a button' }
        },
        messageOutput
      );

      expect(await sessionStore.getAgent(sessionId)).toBe('frontend');
      expect(messageOutput.context).toHaveLength(1);
      expect(messageOutput.context[0].role).toBe('system');
      expect(messageOutput.message.content).toBe('Create a button');

      // 3. Use tool to spawn subagent
      const spawnResult = await tools.spawn_subagent.execute(
        {
          agent_role: 'backend',
          task_type: 'create_api',
          task_params: { path: '/api/users' }
        },
        { sessionId }
      );

      expect(spawnResult.success).toBe(true);
      const subagentId = spawnResult.subagent_id;
      
      const subagentState = await sessionStore.getState(subagentId);
      expect(subagentState?.current_agent).toBe('backend');
      expect(subagentState?.inherited_from).toBe(sessionId);
      expect(subagentState?.task_injected).toBe(true);

      // 4. Delete session
      await eventHandlers.handleSessionDeleted(
        { sessionId },
        {}
      );

      const state = await sessionStore.getState(sessionId);
      expect(state).toBeUndefined();
    });
  });

  describe('Agent Switching Flow', () => {
    it('should support multiple agent switches', async () => {
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated({ sessionId }, {});

      // Switch to frontend
      const result1 = await tools.switch_agent.execute(
        { agent: 'frontend', reason: 'UI work' },
        { sessionId }
      );
      expect(result1.success).toBe(true);
      expect(await sessionStore.getAgent(sessionId)).toBe('frontend');

      // Switch to backend
      const result2 = await tools.switch_agent.execute(
        { agent: 'backend', reason: 'API work' },
        { sessionId }
      );
      expect(result2.success).toBe(true);
      expect(await sessionStore.getAgent(sessionId)).toBe('backend');

      // Check history
      const history = await sessionStore.getHistory(sessionId);
      expect(history).toHaveLength(3); // default + frontend + backend
      expect(history[1].reason).toBe('UI work');
      expect(history[2].reason).toBe('API work');
    });

    it('should maintain context after switch', async () => {
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated({ sessionId }, {});

      // First message with default agent
      const output1 = { context: [] };
      await eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: 'Hello' }
        },
        output1
      );

      expect(output1.context[0].content).toContain('通用助手');

      // Switch agent
      await tools.switch_agent.execute(
        { agent: 'frontend' },
        { sessionId }
      );

      // Next message with new agent
      const output2 = { context: [] };
      await eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: 'World' }
        },
        output2
      );

      expect(output2.context[0].content).toContain('前端开发专家');
    });
  });

  describe('SubAgent Task Injection', () => {
    it('should inject task with template variables', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'frontend');

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: 'frontend',
          task_type: 'create_component',
          task_params: {
            name: 'UserCard',
            type: 'functional'
          }
        },
        { sessionId: parentId }
      );

      expect(result.success).toBe(true);

      const subagent = client._getSession(result.subagent_id);
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toBe('创建组件：UserCard，类型：functional');
      expect(subagent.messages[0].noReply).toBe(true);
    });

    it('should support custom task description', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: 'backend',
          task_description: 'Custom task for backend'
        },
        { sessionId: parentId }
      );

      expect(result.success).toBe(true);

      const subagent = client._getSession(result.subagent_id);
      expect(subagent.messages[0].content).toBe('Custom task for backend');
    });

    it('should inherit parent role when specified', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'frontend');

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: '', // empty, should inherit
          task_description: 'Inherited role task',
          inherit_role: true
        },
        { sessionId: parentId }
      );

      expect(result.success).toBe(true);

      const state = await sessionStore.getState(result.subagent_id);
      expect(state?.current_agent).toBe('frontend');
    });
  });

  describe('Inheritance Chain', () => {
    it('should resolve multi-level inheritance', async () => {
      // frontend inherits from default
      const frontendAgent = agentRegistry.get('frontend');
      
      // Should have merged system_prompt
      expect(frontendAgent?.system_prompt).toContain('前端开发专家');
      expect(frontendAgent?.system_prompt).toContain('通用助手');

      // Should have merged skills
      expect(frontendAgent?.skills).toContain('general');
      expect(frontendAgent?.skills).toContain('react');
    });

    it('should inject merged prompt in message', async () => {
      const sessionId = 'test-session';
      await sessionStore.setAgent(sessionId, 'frontend');

      const output = { context: [] };
      await eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: 'Hello' }
        },
        output
      );

      // Should contain merged prompt
      expect(output.context[0].content).toContain('前端开发专家');
      expect(output.context[0].content).toContain('通用助手');
      expect(output.context[0].content).toContain('react');
      expect(output.context[0].content).toContain('typescript');
    });
  });

  describe('Tool Integration', () => {
    it('should list all available agents', async () => {
      const result = await tools.list_agents.execute({}, {});

      expect(result.success).toBe(true);
      expect(result.count).toBe(3);
      
      const agentIds = result.agents.map((a: any) => a.id);
      expect(agentIds).toContain('default');
      expect(agentIds).toContain('frontend');
      expect(agentIds).toContain('backend');
    });

    it('should get current agent info', async () => {
      const sessionId = 'test-session';
      await sessionStore.setAgent(sessionId, 'frontend');

      const result = await tools.get_current_agent.execute(
        {},
        { sessionId }
      );

      expect(result.success).toBe(true);
      expect(result.id).toBe('frontend');
      expect(result.name).toBe('前端开发');
      expect(result.skills).toContain('react');
      expect(result.skills).toContain('typescript');
    });

    it('should switch agent and verify', async () => {
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated({ sessionId }, {});

      // Initial state
      let current = await tools.get_current_agent.execute({}, { sessionId });
      expect(current.id).toBe('default');

      // Switch
      await tools.switch_agent.execute(
        { agent: 'backend' },
        { sessionId }
      );

      // Verify
      current = await tools.get_current_agent.execute({}, { sessionId });
      expect(current.id).toBe('backend');
    });
  });

  describe('Error Recovery', () => {
    it('should handle subagent launch failure gracefully', async () => {
      // Mock failure
      subAgentLauncher.launch = vi.fn().mockRejectedValue(
        new Error('Launch failed')
      );

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: 'frontend',
          task_description: 'Test'
        },
        { sessionId: 'test' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Launch failed');
    });

    it('should handle agent switch to non-existent agent', async () => {
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated({ sessionId }, {});

      const result = await tools.switch_agent.execute(
        { agent: 'nonexistent' },
        { sessionId }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('不存在');

      // Should still have default agent
      const current = await sessionStore.getAgent(sessionId);
      expect(current).toBe('default');
    });

    it('should handle invalid agent switch command', async () => {
      const sessionId = 'test-session';
      await eventHandlers.handleSessionCreated({ sessionId }, {});

      const output = {
        message: { content: '@nonexistent Do something' },
        context: []
      };

      await eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: '@nonexistent Do something' }
        },
        output
      );

      // Should log warning but not crash
      expect(logger.warn).toHaveBeenCalled();
      expect(await sessionStore.getAgent(sessionId)).toBe('default');
    });
  });
});