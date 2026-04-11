/**
 * SessionStore 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SessionStore } from '../../src/session-store';
import { createMockClient, createMockLogger } from '../mocks';

describe('SessionStore', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let store: SessionStore;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    store = new SessionStore(client as any, logger as any);
    client._clearSessions();
  });

  describe('setState', () => {
    it('should set session state', async () => {
      const sessionId = 'test-session';
      const state = {
        current_agent: 'frontend',
        agent_history: []
      };

      await store.setState(sessionId, state as any);

      const session = client._getSession(sessionId);
      expect(session.metadata.agentRoleState).toEqual(state);
      expect(logger.debug).toHaveBeenCalledWith(
        'Session state set successfully',
        expect.any(Object)
      );
    });

    it('should handle errors', async () => {
      client.session.update = async () => {
        throw new Error('Update failed');
      };

      await expect(store.setState('test', {} as any)).rejects.toThrow('Update failed');
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('getState', () => {
    it('should get session state', async () => {
      const sessionId = 'test-session';
      const state = {
        current_agent: 'frontend',
        agent_history: []
      };

      await store.setState(sessionId, state as any);
      const retrieved = await store.getState(sessionId);

      expect(retrieved).toEqual(state);
    });

    it('should return undefined when no state exists', async () => {
      const state = await store.getState('nonexistent');
      expect(state).toBeUndefined();
    });

    it('should handle errors gracefully', async () => {
      client.session.get = async () => {
        throw new Error('Get failed');
      };

      const state = await store.getState('test');
      expect(state).toBeUndefined();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('setAgent', () => {
    it('should set current agent', async () => {
      await store.setAgent('session-1', 'frontend', 'Switch reason');

      const state = await store.getState('session-1');
      expect(state?.current_agent).toBe('frontend');
      expect(state?.agent_history).toHaveLength(1);
      expect(state?.agent_history[0].agent).toBe('frontend');
      expect(state?.agent_history[0].reason).toBe('Switch reason');
      expect(logger.info).toHaveBeenCalledWith(
        'Agent switched',
        expect.any(Object)
      );
    });

    it('should append to history', async () => {
      await store.setAgent('session-1', 'frontend');
      await store.setAgent('session-1', 'backend');

      const state = await store.getState('session-1');
      expect(state?.agent_history).toHaveLength(2);
      expect(state?.agent_history[0].agent).toBe('frontend');
      expect(state?.agent_history[1].agent).toBe('backend');
    });
  });

  describe('getAgent', () => {
    it('should return current agent', async () => {
      await store.setAgent('session-1', 'frontend');

      const agent = await store.getAgent('session-1');
      expect(agent).toBe('frontend');
    });

    it('should return undefined when no agent set', async () => {
      const agent = await store.getAgent('session-1');
      expect(agent).toBeUndefined();
    });
  });

  describe('getHistory', () => {
    it('should return agent history', async () => {
      await store.setAgent('session-1', 'frontend');
      await store.setAgent('session-1', 'backend');

      const history = await store.getHistory('session-1');
      expect(history).toHaveLength(2);
    });

    it('should return empty array when no history', async () => {
      const history = await store.getHistory('session-1');
      expect(history).toEqual([]);
    });
  });

  describe('markTaskInjected', () => {
    it('should mark task as injected', async () => {
      await store.setAgent('session-1', 'frontend');
      await store.markTaskInjected('session-1');

      const state = await store.getState('session-1');
      expect(state?.task_injected).toBe(true);
    });

    it('should handle missing state gracefully', async () => {
      await store.markTaskInjected('nonexistent');
      // Should not throw
    });
  });

  describe('isTaskInjected', () => {
    it('should return true when task injected', async () => {
      await store.setAgent('session-1', 'frontend');
      await store.markTaskInjected('session-1');

      const injected = await store.isTaskInjected('session-1');
      expect(injected).toBe(true);
    });

    it('should return false when task not injected', async () => {
      await store.setAgent('session-1', 'frontend');

      const injected = await store.isTaskInjected('session-1');
      expect(injected).toBe(false);
    });

    it('should return false when no state', async () => {
      const injected = await store.isTaskInjected('nonexistent');
      expect(injected).toBe(false);
    });
  });

  describe('setInheritedFrom', () => {
    it('should set parent session', async () => {
      await store.setAgent('child-session', 'frontend');
      await store.setInheritedFrom('child-session', 'parent-session');

      const state = await store.getState('child-session');
      expect(state?.inherited_from).toBe('parent-session');
    });
  });

  describe('clear', () => {
    it('should clear session state', async () => {
      await store.setAgent('session-1', 'frontend');
      await store.clear('session-1');

      const state = await store.getState('session-1');
      expect(state).toBeUndefined();
    });
  });
});