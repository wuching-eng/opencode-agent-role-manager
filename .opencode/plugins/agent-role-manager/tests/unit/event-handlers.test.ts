/**
 * EventHandlers 单元测试
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventHandlers } from '../../src/event-handlers';
import { AgentRegistry } from '../../src/agent-registry';
import { SessionStore } from '../../src/session-store';
import { PromptInjector } from '../../src/prompt-injector';
import { SubAgentLauncher } from '../../src/subagent-launcher';
import { createMockClient, createMockLogger, testAgents } from '../mocks';

describe('EventHandlers', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let agentRegistry: AgentRegistry;
  let sessionStore: SessionStore;
  let promptInjector: PromptInjector;
  let subAgentLauncher: SubAgentLauncher;
  let handlers: EventHandlers;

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

    handlers = new EventHandlers(
      'default',
      agentRegistry,
      sessionStore,
      promptInjector,
      subAgentLauncher,
      logger as any
    );

    client._clearSessions();
  });

  describe('handleSessionCreated', () => {
    it('should initialize regular session with default agent', async () => {
      const input = {
        sessionId: 'session-1'
      };
      const output = {};

      await handlers.handleSessionCreated(input, output);

      const agent = await sessionStore.getAgent('session-1');
      expect(agent).toBe('default');
      expect(logger.info).toHaveBeenCalledWith(
        'Initializing regular session',
        expect.any(Object)
      );
    });

    it('should initialize subagent with parent role', async () => {
      const parentId = 'parent-session';
      await sessionStore.setAgent(parentId, 'frontend');

      const input = {
        sessionId: 'child-session',
        parentSessionId: parentId,
        metadata: {
          agentRoleConfig: {
            target_agent: '',
            inherit_role: true
          }
        }
      };
      const output = {};

      await handlers.handleSessionCreated(input, output);

      const state = await sessionStore.getState('child-session');
      expect(state?.current_agent).toBe('frontend');
      expect(state?.inherited_from).toBe(parentId);
      expect(logger.info).toHaveBeenCalledWith(
        'Initializing SubAgent',
        expect.any(Object)
      );
    });

    it('should handle errors gracefully', async () => {
      sessionStore.setAgent = vi.fn().mockRejectedValue(new Error('Set failed'));

      const input = {
        sessionId: 'session-1'
      };
      const output = {};

      await handlers.handleSessionCreated(input, output);

      expect(logger.error).toHaveBeenCalledWith(
        'Failed to handle session.created',
        expect.any(Object)
      );
    });
  });

  describe('handleMessageUpdated', () => {
    it('should inject system prompt for user message', async () => {
      const sessionId = 'session-1';
      await sessionStore.setAgent(sessionId, 'frontend');

      const input = {
        sessionId,
        message: {
          role: 'user',
          content: 'Hello'
        }
      };
      const output = {
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      expect(output.context).toHaveLength(1);
      expect(output.context[0].role).toBe('system');
      expect(output.context[0].content).toContain('前端开发专家');
    });

    it('should handle agent switch command', async () => {
      const sessionId = 'session-1';
      await sessionStore.setAgent(sessionId, 'default');

      const input = {
        sessionId,
        message: {
          role: 'user',
          content: '@frontend Implement a button'
        }
      };
      const output = {
        message: {
          content: '@frontend Implement a button'
        },
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      const agent = await sessionStore.getAgent(sessionId);
      expect(agent).toBe('frontend');
      expect(output.message.content).toBe('Implement a button');
      expect(logger.info).toHaveBeenCalledWith(
        'Agent switched by user command',
        expect.any(Object)
      );
    });

    it('should warn for unknown agent in switch command', async () => {
      const sessionId = 'session-1';
      await sessionStore.setAgent(sessionId, 'default');

      const input = {
        sessionId,
        message: {
          role: 'user',
          content: '@unknown Do something'
        }
      };
      const output = {
        message: {
          content: '@unknown Do something'
        },
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      expect(logger.warn).toHaveBeenCalledWith(
        'Unknown agent in switch command',
        expect.any(Object)
      );
      // Message should not be modified
      expect(output.message.content).toBe('@unknown Do something');
    });

    it('should skip non-user messages', async () => {
      const input = {
        sessionId: 'session-1',
        message: {
          role: 'assistant',
          content: 'Hello'
        }
      };
      const output = {
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      expect(output.context).toHaveLength(0);
    });

    it('should handle errors gracefully', async () => {
      sessionStore.getAgent = vi.fn().mockRejectedValue(new Error('Get failed'));

      const input = {
        sessionId: 'session-1',
        message: {
          role: 'user',
          content: 'Hello'
        }
      };
      const output = {
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      expect(logger.error).toHaveBeenCalledWith(
        'Failed to handle message.updated',
        expect.any(Object)
      );
    });

    it('should inject prompt for switched agent', async () => {
      const sessionId = 'session-1';
      await sessionStore.setAgent(sessionId, 'default');

      const input = {
        sessionId,
        message: {
          role: 'user',
          content: '@frontend Create component'
        }
      };
      const output = {
        message: {
          content: '@frontend Create component'
        },
        context: []
      };

      await handlers.handleMessageUpdated(input, output);

      expect(output.context).toHaveLength(1);
      expect(output.context[0].content).toContain('前端开发专家');
    });
  });

  describe('handleSessionDeleted', () => {
    it('should clear session state', async () => {
      const sessionId = 'session-1';
      await sessionStore.setAgent(sessionId, 'frontend');

      const input = {
        sessionId
      };
      const output = {};

      await handlers.handleSessionDeleted(input, output);

      const state = await sessionStore.getState(sessionId);
      expect(state).toBeUndefined();
      expect(logger.info).toHaveBeenCalledWith(
        'Handling session.deleted',
        expect.any(Object)
      );
    });

    it('should handle errors gracefully', async () => {
      sessionStore.clear = vi.fn().mockRejectedValue(new Error('Clear failed'));

      const input = {
        sessionId: 'session-1'
      };
      const output = {};

      await handlers.handleSessionDeleted(input, output);

      expect(logger.error).toHaveBeenCalledWith(
        'Failed to handle session.deleted',
        expect.any(Object)
      );
    });
  });
});