/**
 * Core 层单元测试
 * 测试 OpenCodeClient, SessionManager, EventBus
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createOpenCodeClient } from '../../src/core/opencode-client';
import { createSessionManager } from '../../src/core/session-manager';
import { createEventBus } from '../../src/core/event-bus';
import { createMockLogger } from '../mocks';

describe('Core Layer', () => {
  let mockClient: any;
  let logger: ReturnType<typeof createMockLogger>;

  beforeEach(() => {
    mockClient = {
      session: {
        get: vi.fn(),
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({ data: {} }),
        prompt: vi.fn(),
        promptAsync: vi.fn(),
        messages: vi.fn()
      },
      app: {
        log: vi.fn()
      }
    };
    logger = createMockLogger();
  });

  describe('OpenCodeClient', () => {
    it('should check if client is available', () => {
      const client = createOpenCodeClient(mockClient, logger);
      expect(client.isAvailable()).toBe(true);
    });

    it('should get session', async () => {
      const sessionData = { id: 'test-1', metadata: {} };
      mockClient.session.get.mockResolvedValue({ data: sessionData });

      const client = createOpenCodeClient(mockClient, logger);
      const session = await client.getSession('test-1');

      expect(session).toEqual(sessionData);
      expect(mockClient.session.get).toHaveBeenCalledWith({ path: { id: 'test-1' } });
    });

    it('should create session', async () => {
      const sessionData = { id: 'new-session', title: 'Test' };
      mockClient.session.create.mockResolvedValue({ data: sessionData });

      const client = createOpenCodeClient(mockClient, logger);
      const session = await client.createSession({
        title: 'Test',
        parentId: 'parent-1'
      });

      expect(session).toEqual(sessionData);
      expect(mockClient.session.create).toHaveBeenCalled();
    });

    it('should handle errors gracefully', async () => {
      mockClient.session.get.mockRejectedValue(new Error('Network error'));

      const client = createOpenCodeClient(mockClient, logger);
      const session = await client.getSession('test-1');

      expect(session).toBeNull();
    });

    it('should send async prompt', async () => {
      mockClient.session.promptAsync.mockResolvedValue({ status: 204 });

      const client = createOpenCodeClient(mockClient, logger);
      await client.promptAsync('session-1', {
        noReply: false,
        parts: [{ type: 'text', text: 'hello async' }]
      });

      expect(mockClient.session.promptAsync).toHaveBeenCalledWith({
        path: { id: 'session-1' },
        body: {
          noReply: false,
          parts: [{ type: 'text', text: 'hello async' }]
        }
      });
    });

    it('should get session messages', async () => {
      const messages = [
        { info: { role: 'user' }, parts: [{ type: 'text', text: 'hi' }] },
        { info: { role: 'assistant' }, parts: [{ type: 'text', text: 'hello' }] }
      ];
      mockClient.session.messages.mockResolvedValue({ data: messages });

      const client = createOpenCodeClient(mockClient, logger);
      const result = await client.getMessages('session-1', 5);

      expect(result).toEqual(messages);
      expect(mockClient.session.messages).toHaveBeenCalledWith({
        path: { id: 'session-1' },
        query: { limit: 5 }
      });
    });

    it('should return empty array when getMessages fails', async () => {
      mockClient.session.messages.mockRejectedValue(new Error('Not found'));

      const client = createOpenCodeClient(mockClient, logger);
      const result = await client.getMessages('session-1');

      expect(result).toEqual([]);
    });
  });

  describe('SessionManager', () => {
    let client: any;
    let sessionManager: any;

    beforeEach(() => {
      client = createOpenCodeClient(mockClient, logger);
      sessionManager = createSessionManager(client, logger);
    });

    it('should set and get current agent', async () => {
      await sessionManager.setCurrentAgent('session-1', 'frontend-dev', 'Test reason');
      const agent = await sessionManager.getCurrentAgent('session-1');

      expect(agent).toBe('frontend-dev');
    });

    it('should track agent history', async () => {
      await sessionManager.setCurrentAgent('session-1', 'default');
      await sessionManager.setCurrentAgent('session-1', 'frontend-dev', 'Switch to frontend');

      const history = await sessionManager.getAgentHistory('session-1');
      expect(history).toHaveLength(2);
      expect(history[1].agent).toBe('frontend-dev');
      expect(history[1].reason).toBe('Switch to frontend');
    });

    it('should mark task as injected', async () => {
      await sessionManager.setCurrentAgent('session-1', 'default');
      await sessionManager.markTaskInjected('session-1');

      const injected = await sessionManager.isTaskInjected('session-1');
      expect(injected).toBe(true);
    });

    it('should handle inheritance', async () => {
      await sessionManager.setInheritedFrom('child-1', 'parent-1');
      const parent = await sessionManager.getInheritedFrom('child-1');

      expect(parent).toBe('parent-1');
    });

    it('should clear state', async () => {
      await sessionManager.setCurrentAgent('session-1', 'default');
      await sessionManager.clearState('session-1');

      const agent = await sessionManager.getCurrentAgent('session-1');
      expect(agent).toBeNull();
    });
  });

  describe('EventBus', () => {
    it('should register and emit events', async () => {
      const eventBus = createEventBus(logger);
      const handler = vi.fn();

      eventBus.on('session:created', handler);
      await eventBus.emit('session:created', { sessionId: 'test' }, {});

      expect(handler).toHaveBeenCalledWith({ sessionId: 'test' }, {});
    });

    it('should support multiple handlers', async () => {
      const eventBus = createEventBus(logger);
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      eventBus.on('session:created', handler1);
      eventBus.on('session:created', handler2);
      await eventBus.emit('session:created', {}, {});

      expect(handler1).toHaveBeenCalled();
      expect(handler2).toHaveBeenCalled();
    });

    it('should handle errors in handlers', async () => {
      const eventBus = createEventBus(logger);
      const failingHandler = vi.fn().mockRejectedValue(new Error('Handler error'));
      const successHandler = vi.fn();

      eventBus.on('session:created', failingHandler);
      eventBus.on('session:created', successHandler);

      // Should not throw
      await expect(eventBus.emit('session:created', {}, {})).resolves.not.toThrow();
      expect(successHandler).toHaveBeenCalled();
    });

    it('should remove handlers', async () => {
      const eventBus = createEventBus(logger);
      const handler = vi.fn();

      eventBus.on('session:created', handler);
      eventBus.off('session:created', handler);
      await eventBus.emit('session:created', {}, {});

      expect(handler).not.toHaveBeenCalled();
    });

    it('should get hooks for OpenCode', () => {
      const eventBus = createEventBus(logger);
      const handler = vi.fn();

      eventBus.on('session:created', handler);
      eventBus.on('message:updated', handler);

      const hooks = eventBus.getHooks();

      expect(hooks).toHaveProperty('session:created');
      expect(hooks).toHaveProperty('message:updated');
    });
  });
});