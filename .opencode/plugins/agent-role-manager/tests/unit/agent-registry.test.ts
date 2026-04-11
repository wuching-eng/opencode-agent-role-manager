/**
 * AgentRegistry 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { AgentRegistry } from '../../src/agent-registry';
import { createMockLogger, testAgents } from '../mocks';

describe('AgentRegistry', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let registry: AgentRegistry;

  beforeEach(() => {
    logger = createMockLogger();
    registry = new AgentRegistry(logger as any);
  });

  describe('register', () => {
    it('should register an agent', () => {
      registry.register(testAgents.default);

      expect(registry.has('default')).toBe(true);
      expect(registry.size()).toBe(1);
      expect(logger.debug).toHaveBeenCalledWith(
        'Agent registered',
        expect.any(Object)
      );
    });

    it('should register multiple agents', () => {
      registry.register(testAgents.default);
      registry.register(testAgents.frontend);

      expect(registry.size()).toBe(2);
    });

    it('should update existing agent', () => {
      registry.register(testAgents.default);
      const updated = { ...testAgents.default, name: 'Updated' };
      registry.register(updated);

      const agent = registry.get('default');
      expect(agent?.name).toBe('Updated');
    });
  });

  describe('unregister', () => {
    it('should unregister an agent', () => {
      registry.register(testAgents.default);
      registry.unregister('default');

      expect(registry.has('default')).toBe(false);
      expect(registry.size()).toBe(0);
    });

    it('should handle unregistering non-existent agent', () => {
      registry.unregister('nonexistent');
      expect(registry.size()).toBe(0);
    });
  });

  describe('get', () => {
    it('should return agent by id', () => {
      registry.register(testAgents.default);

      const agent = registry.get('default');

      expect(agent).toBeDefined();
      expect(agent?.id).toBe('default');
      expect(agent?.name).toBe('通用助手');
    });

    it('should return undefined for non-existent agent', () => {
      const agent = registry.get('nonexistent');
      expect(agent).toBeUndefined();
    });
  });

  describe('getAll', () => {
    it('should return all agents', () => {
      registry.register(testAgents.default);
      registry.register(testAgents.frontend);

      const agents = registry.getAll();

      expect(agents).toHaveLength(2);
      expect(agents.map(a => a.id)).toContain('default');
      expect(agents.map(a => a.id)).toContain('frontend');
    });

    it('should return empty array when no agents', () => {
      const agents = registry.getAll();
      expect(agents).toEqual([]);
    });
  });

  describe('getBySkill', () => {
    it('should return agents by skill', () => {
      registry.register(testAgents.default);
      registry.register(testAgents.frontend);

      const agents = registry.getBySkill('react');

      expect(agents).toHaveLength(1);
      expect(agents[0].id).toBe('frontend');
    });

    it('should return empty array when no agents have skill', () => {
      registry.register(testAgents.default);

      const agents = registry.getBySkill('nonexistent');

      expect(agents).toEqual([]);
    });
  });

  describe('initialize', () => {
    it('should initialize from config', () => {
      const config = {
        agents: {
          default: {
            name: 'Default',
            system_prompt: 'default'
          },
          custom: {
            name: 'Custom',
            system_prompt: 'custom'
          }
        },
        plugin: {
          default_agent: 'default'
        }
      };

      registry.initialize(config as any);

      expect(registry.size()).toBe(2);
      expect(registry.has('default')).toBe(true);
      expect(registry.has('custom')).toBe(true);
      expect(logger.info).toHaveBeenCalledWith(
        'Agent registry initialized',
        expect.any(Object)
      );
    });

    it('should clear existing agents before initialize', () => {
      registry.register(testAgents.default);

      const config = {
        agents: {
          new: {
            name: 'New',
            system_prompt: 'new'
          }
        },
        plugin: {
          default_agent: 'new'
        }
      };

      registry.initialize(config as any);

      expect(registry.size()).toBe(1);
      expect(registry.has('default')).toBe(false);
      expect(registry.has('new')).toBe(true);
    });
  });

  describe('getDefault', () => {
    it('should return default agent', () => {
      registry.register(testAgents.default);

      const agent = registry.getDefault('default');

      expect(agent.id).toBe('default');
    });

    it('should throw error when default agent not found', () => {
      expect(() => registry.getDefault('nonexistent')).toThrow(
        'Default agent "nonexistent" not found'
      );
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('has', () => {
    it('should return true for existing agent', () => {
      registry.register(testAgents.default);
      expect(registry.has('default')).toBe(true);
    });

    it('should return false for non-existing agent', () => {
      expect(registry.has('nonexistent')).toBe(false);
    });
  });
});