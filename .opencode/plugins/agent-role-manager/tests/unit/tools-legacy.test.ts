/**
 * Tools 单元测试
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createTools } from '../../src/tools';
import { AgentRegistry } from '../../src/agent-registry';
import { SessionStore } from '../../src/session-store';
import { SubAgentLauncher } from '../../src/subagent-launcher';
import { PromptInjector } from '../../src/prompt-injector';
import { createMockClient, createMockLogger, testAgents } from '../mocks';

describe('Tools', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let agentRegistry: AgentRegistry;
  let sessionStore: SessionStore;
  let promptInjector: PromptInjector;
  let subAgentLauncher: SubAgentLauncher;
  let tools: ReturnType<typeof createTools>;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    agentRegistry = new AgentRegistry(logger as any);
    sessionStore = new SessionStore(client as any, logger as any);
    promptInjector = new PromptInjector(logger as any);
    subAgentLauncher = new SubAgentLauncher(
      client as any,
      agentRegistry,
      sessionStore,
      promptInjector,
      logger as any
    );

    // Register test agents
    agentRegistry.register(testAgents.default);
    agentRegistry.register(testAgents.frontend);

    tools = createTools(
      client as any,
      subAgentLauncher,
      agentRegistry,
      sessionStore,
      logger as any
    );

    client._clearSessions();
  });

  describe('spawn_subagent', () => {
    it('should spawn subagent successfully', async () => {
      const sessionId = 'parent-session';
      await sessionStore.setAgent(sessionId, 'default');

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: 'frontend',
          task_description: 'Test task'
        },
        { sessionId }
      );

      expect(result.success).toBe(true);
      expect(result.subagent_id).toBeDefined();
      expect(result.message).toContain('SubAgent 已启动');
    });

    it('should handle spawn errors', async () => {
      // Mock subAgentLauncher to throw error
      subAgentLauncher.launch = vi.fn().mockRejectedValue(new Error('Launch failed'));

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

    it('should support all parameters', async () => {
      const sessionId = 'parent-session';
      await sessionStore.setAgent(sessionId, 'default');

      const result = await tools.spawn_subagent.execute(
        {
          agent_role: 'frontend',
          task_type: 'create_component',
          task_description: 'Description',
          task_params: { name: 'Button' },
          inherit_role: false
        },
        { sessionId }
      );

      expect(result.success).toBe(true);
    });
  });

  describe('switch_agent', () => {
    it('should switch agent successfully', async () => {
      const sessionId = 'test-session';
      await sessionStore.setAgent(sessionId, 'default');

      const result = await tools.switch_agent.execute(
        {
          agent: 'frontend',
          reason: 'Need frontend expertise'
        },
        { sessionId }
      );

      expect(result.success).toBe(true);
      expect(result.agent).toBe('frontend');
      expect(result.name).toBe('前端开发');
      expect(result.message).toContain('已切换到');

      const currentAgent = await sessionStore.getAgent(sessionId);
      expect(currentAgent).toBe('frontend');
    });

    it('should return error for non-existent agent', async () => {
      const result = await tools.switch_agent.execute(
        {
          agent: 'nonexistent'
        },
        { sessionId: 'test' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('不存在');
      expect(result.error).toContain('default, frontend');
    });

    it('should handle errors gracefully', async () => {
      sessionStore.setAgent = vi.fn().mockRejectedValue(new Error('Set failed'));

      const result = await tools.switch_agent.execute(
        {
          agent: 'frontend'
        },
        { sessionId: 'test' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Set failed');
    });
  });

  describe('get_current_agent', () => {
    it('should return current agent info', async () => {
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
    });

    it('should return error when no agent set', async () => {
      const result = await tools.get_current_agent.execute(
        {},
        { sessionId: 'test' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('没有设置 Agent');
    });

    it('should handle errors gracefully', async () => {
      sessionStore.getAgent = vi.fn().mockRejectedValue(new Error('Get failed'));

      const result = await tools.get_current_agent.execute(
        {},
        { sessionId: 'test' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Get failed');
    });
  });

  describe('list_agents', () => {
    it('should return all agents', async () => {
      const result = await tools.list_agents.execute({}, {});

      expect(result.success).toBe(true);
      expect(result.count).toBe(2);
      expect(result.agents).toHaveLength(2);

      const agentIds = result.agents.map((a: any) => a.id);
      expect(agentIds).toContain('default');
      expect(agentIds).toContain('frontend');
    });

    it('should include agent details', async () => {
      const result = await tools.list_agents.execute({}, {});

      const frontend = result.agents.find((a: any) => a.id === 'frontend');
      expect(frontend.name).toBe('前端开发');
      expect(frontend.skills).toContain('react');
      expect(frontend.has_templates).toBe(true);

      const defaultAgent = result.agents.find((a: any) => a.id === 'default');
      expect(defaultAgent.has_templates).toBe(false);
    });

    it('should handle errors gracefully', async () => {
      agentRegistry.getAll = vi.fn().mockImplementation(() => {
        throw new Error('GetAll failed');
      });

      const result = await tools.list_agents.execute({}, {});

      expect(result.success).toBe(false);
      expect(result.error).toBe('GetAll failed');
    });
  });
});