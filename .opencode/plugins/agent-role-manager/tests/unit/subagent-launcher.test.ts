/**
 * SubAgentLauncher 单元测试
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SubAgentLauncher } from '../../src/subagent-launcher';
import { AgentRegistry } from '../../src/agent-registry';
import { SessionStore } from '../../src/session-store';
import { PromptInjector } from '../../src/prompt-injector';
import { createMockClient, createMockLogger, testAgents } from '../mocks';

describe('SubAgentLauncher', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let agentRegistry: AgentRegistry;
  let sessionStore: SessionStore;
  let promptInjector: PromptInjector;
  let launcher: SubAgentLauncher;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    agentRegistry = new AgentRegistry(logger as any);
    sessionStore = new SessionStore(client as any, logger as any);
    promptInjector = new PromptInjector(logger as any);
    launcher = new SubAgentLauncher(
      client as any,
      agentRegistry,
      sessionStore,
      promptInjector,
      logger as any
    );

    // Register test agents
    agentRegistry.register(testAgents.default);
    agentRegistry.register(testAgents.frontend);

    client._clearSessions();
  });

  describe('launch', () => {
    it('should launch subagent with specified role', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend',
        task_description: 'Test task'
      });

      expect(subagentId).toBeDefined();
      expect(typeof subagentId).toBe('string');

      // Verify subagent was created
      const subagent = client._getSession(subagentId);
      expect(subagent).toBeDefined();
      expect(subagent.parentId).toBe(parentId);

      // Verify agent state
      const state = await sessionStore.getState(subagentId);
      expect(state?.current_agent).toBe('frontend');
      expect(state?.inherited_from).toBe(parentId);

      expect(logger.info).toHaveBeenCalledWith(
        'SubAgent launch completed',
        expect.any(Object)
      );
    });

    it('should inherit parent role when no target specified', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'frontend');

      const subagentId = await launcher.launch(parentId, {
        target_agent: '',
        task_description: 'Test task',
        inherit_role: true
      });

      const state = await sessionStore.getState(subagentId);
      expect(state?.current_agent).toBe('frontend');
    });

    it('should use task template when specified', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend',
        task_type: 'create_component',
        task_params: { name: 'Button' }
      });

      const subagent = client._getSession(subagentId);
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toContain('创建组件：Button');
    });

    it('should use custom task when specified', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend',
        custom_task: 'Custom task description'
      });

      const subagent = client._getSession(subagentId);
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toBe('Custom task description');
    });

    it('should use task description as fallback', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend',
        task_description: 'Fallback description'
      });

      const subagent = client._getSession(subagentId);
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toBe('Fallback description');
    });

    it('should throw error for non-existent agent', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      await expect(
        launcher.launch(parentId, {
          target_agent: 'nonexistent',
          task_description: 'Test'
        })
      ).rejects.toThrow('Target agent "nonexistent" not found');
    });

    it('should mark task as injected', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend',
        task_description: 'Test task'
      });

      const injected = await sessionStore.isTaskInjected(subagentId);
      expect(injected).toBe(true);
    });

    it('should work without task', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const subagentId = await launcher.launch(parentId, {
        target_agent: 'frontend'
      });

      const subagent = client._getSession(subagentId);
      expect(subagent.messages).toHaveLength(0);

      expect(logger.warn).toHaveBeenCalledWith(
        'No task specified for SubAgent',
        expect.any(Object)
      );
    });
  });

  describe('prepareTaskPrompt', () => {
    it('should prioritize custom_task', () => {
      const config = {
        target_agent: 'frontend',
        custom_task: 'Custom task',
        task_type: 'create_component',
        task_params: { name: 'Button' }
      };

      const prompt = launcher.prepareTaskPrompt(config, testAgents.frontend);

      expect(prompt).toBe('Custom task');
    });

    it('should use template when no custom_task', () => {
      const config = {
        target_agent: 'frontend',
        task_type: 'create_component',
        task_params: { name: 'Button' }
      };

      const prompt = launcher.prepareTaskPrompt(config, testAgents.frontend);

      expect(prompt).toBe('创建组件：Button');
    });

    it('should return null when no task specified', () => {
      const config = {
        target_agent: 'frontend'
      };

      const prompt = launcher.prepareTaskPrompt(config, testAgents.frontend);

      expect(prompt).toBeNull();
    });

    it('should handle missing template', () => {
      const config = {
        target_agent: 'frontend',
        task_type: 'nonexistent_template'
      };

      const prompt = launcher.prepareTaskPrompt(config, testAgents.frontend);

      expect(prompt).toBeNull();
    });
  });

  describe('handleSubAgentCreation', () => {
    it('should skip when no agent role config in metadata', async () => {
      await launcher.handleSubAgentCreation('subagent-1', 'parent-1', {});

      expect(logger.debug).toHaveBeenCalledWith(
        'No agent role config in metadata, skipping SubAgent handling'
      );
    });

    it('should handle subagent creation from metadata', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'default');

      const metadata = {
        agentRoleConfig: {
          target_agent: 'frontend',
          task_type: 'create_component',
          task_params: { name: 'Card' }
        }
      };

      await launcher.handleSubAgentCreation('subagent-1', parentId, metadata);

      const state = await sessionStore.getState('subagent-1');
      expect(state?.current_agent).toBe('frontend');

      const subagent = client._getSession('subagent-1');
      expect(subagent.messages[0].content).toContain('创建组件：Card');
    });

    it('should handle error gracefully', async () => {
      const metadata = {
        agentRoleConfig: {
          target_agent: 'nonexistent'
        }
      };

      await launcher.handleSubAgentCreation('subagent-1', 'parent-1', metadata);

      expect(logger.error).toHaveBeenCalledWith(
        'Target agent not found for SubAgent',
        expect.any(Object)
      );
    });
  });
});