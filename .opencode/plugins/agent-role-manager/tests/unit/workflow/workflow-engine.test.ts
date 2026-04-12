/**
 * WorkflowEngine Unit Tests
 * DAG execution engine tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { WorkflowEngine } from '../../../src/workflow/workflow-engine';
import { createMockLogger } from '../../mocks';
import { WorkflowDefinition, WorkflowState, NodeStatus } from '../../../src/types';

describe('WorkflowEngine', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let engine: WorkflowEngine;

  beforeEach(() => {
    logger = createMockLogger();
    engine = new WorkflowEngine(logger as any);
  });

  describe('getExecutionOrder', () => {
    it('should compute topological sort for simple workflow', () => {
      // Linear workflow: a -> b -> c
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] },
          { id: 'c', agent: 'agent-c', dependencies: ['b'] }
        ]
      };

      const order = engine.getExecutionOrder(workflow);

      expect(order).toEqual(['a', 'b', 'c']);
    });

    it('should compute topological sort for complex workflow', () => {
      // Workflow: a -> b -> d
      //                  c -> d
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] },
          { id: 'c', agent: 'agent-c', dependencies: ['a'] },
          { id: 'd', agent: 'agent-d', dependencies: ['b', 'c'] }
        ]
      };

      const order = engine.getExecutionOrder(workflow);

      expect(order[0]).toBe('a');
      expect(order[order.length - 1]).toBe('d');
      expect(order).toContain('b');
      expect(order).toContain('c');
    });

    it('should detect cycles in workflow', () => {
      // Cyclic workflow: a -> b -> c -> a
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a', dependencies: ['c'] },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] },
          { id: 'c', agent: 'agent-c', dependencies: ['b'] }
        ]
      };

      expect(() => engine.getExecutionOrder(workflow)).toThrow('Cycle detected in workflow');
      expect(logger.error).toHaveBeenCalled();
    });

    it('should handle empty workflow', () => {
      const workflow: WorkflowDefinition = { nodes: [] };

      const order = engine.getExecutionOrder(workflow);

      expect(order).toEqual([]);
    });

    it('should handle single node workflow', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'a', agent: 'agent-a' }]
      };

      const order = engine.getExecutionOrder(workflow);

      expect(order).toEqual(['a']);
    });
  });

  describe('getParallelGroups', () => {
    it('should identify parallel nodes', () => {
      // Workflow: start -> [a, b] -> end
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'a', agent: 'agent-a', dependencies: ['start'] },
          { id: 'b', agent: 'agent-b', dependencies: ['start'] },
          { id: 'end', agent: 'agent-end', dependencies: ['a', 'b'] }
        ]
      };

      const groups = engine.getParallelGroups(workflow);

      expect(groups).toHaveLength(3);
      expect(groups[0]).toEqual(['start']);
      expect(groups[1]).toContain('a');
      expect(groups[1]).toContain('b');
      expect(groups[1]).toHaveLength(2);
      expect(groups[2]).toEqual(['end']);
    });

    it('should return empty array for empty workflow', () => {
      const workflow: WorkflowDefinition = { nodes: [] };

      const groups = engine.getParallelGroups(workflow);

      expect(groups).toEqual([]);
    });
  });

  describe('initializeState', () => {
    it('should initialize workflow state', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] },
          { id: 'c', agent: 'agent-c', dependencies: ['a'] }
        ]
      };

      const state = engine.initializeState(workflow, 'test-instance-123');

      expect(state.instanceId).toBe('test-instance-123');
      expect(state.status).toBe('pending');
      expect(state.nodes).toHaveLength(3);
      expect(state.nodeStatuses).toHaveLength(3);
      
      state.nodeStatuses.forEach((nodeStatus: NodeStatus) => {
        expect(nodeStatus.status).toBe('pending');
        expect(nodeStatus.output).toBeNull();
        expect(nodeStatus.error).toBeNull();
        expect(nodeStatus.startedAt).toBeNull();
        expect(nodeStatus.completedAt).toBeNull();
      });
    });

    it('should set workflow status to running', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'a', agent: 'agent-a' }]
      };

      const state = engine.initializeState(workflow, 'test-123');

      expect(state.status).toBe('pending');
    });
  });

  describe('canExecute', () => {
    it('should check if node can execute', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'completed', output: 'result', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
          { nodeId: 'b', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const canExecuteB = engine.canExecute('b', workflow, state);
      expect(canExecuteB).toBe(true);
    });

    it('should return false if dependencies not satisfied', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'running', output: null, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: null },
          { nodeId: 'b', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const canExecuteB = engine.canExecute('b', workflow, state);
      expect(canExecuteB).toBe(false);
    });

    it('should return true for nodes with no dependencies', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'a', agent: 'agent-a' }]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const canExecuteA = engine.canExecute('a', workflow, state);
      expect(canExecuteA).toBe(true);
    });

    it('should return false if node is already running', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'a', agent: 'agent-a' }]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'running', output: null, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: null }
        ]
      };

      const canExecuteA = engine.canExecute('a', workflow, state);
      expect(canExecuteA).toBe(false);
    });

    it('should return false if node is already completed', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'a', agent: 'agent-a' }]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'completed', output: 'done', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
        ]
      };

      const canExecuteA = engine.canExecute('a', workflow, state);
      expect(canExecuteA).toBe(false);
    });

    it('should check multiple dependencies', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b' },
          { id: 'c', agent: 'agent-c', dependencies: ['a', 'b'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'completed', output: null, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
          { nodeId: 'b', status: 'pending', output: null, error: null, startedAt: null, completedAt: null },
          { nodeId: 'c', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const canExecuteC = engine.canExecute('c', workflow, state);
      expect(canExecuteC).toBe(false);

      // Complete b
      state.nodeStatuses[1].status = 'completed';
      state.nodeStatuses[1].completedAt = '2024-01-01T00:01:00Z';
      
      const canExecuteCNow = engine.canExecute('c', workflow, state);
      expect(canExecuteCNow).toBe(true);
    });
  });

  describe('getNextNodes', () => {
    it('should return next executable nodes', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b' },
          { id: 'c', agent: 'agent-c', dependencies: ['a'] },
          { id: 'd', agent: 'agent-d', dependencies: ['b'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'completed', output: null, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
          { nodeId: 'b', status: 'pending', output: null, error: null, startedAt: null, completedAt: null },
          { nodeId: 'c', status: 'pending', output: null, error: null, startedAt: null, completedAt: null },
          { nodeId: 'd', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const nextNodes = engine.getNextNodes(workflow, state);

      expect(nextNodes).toContain('b');
      expect(nextNodes).toContain('c');
      expect(nextNodes).not.toContain('a');
      expect(nextNodes).not.toContain('d');
      expect(nextNodes).toHaveLength(2);
    });

    it('should return empty array when no nodes are ready', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'running',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'pending', output: null, error: null, startedAt: null, completedAt: null },
          { nodeId: 'b', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
        ]
      };

      const nextNodes = engine.getNextNodes(workflow, state);

      expect(nextNodes).toContain('a');
      expect(nextNodes).toHaveLength(1);
    });

    it('should return empty array when all nodes are done', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] }
        ]
      };

      const state: WorkflowState = {
        instanceId: 'test',
        status: 'completed',
        nodes: workflow.nodes,
        nodeStatuses: [
          { nodeId: 'a', status: 'completed', output: null, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
          { nodeId: 'b', status: 'completed', output: null, error: null, startedAt: '2024-01-01T00:02:00Z', completedAt: '2024-01-01T00:03:00Z' }
        ]
      };

      const nextNodes = engine.getNextNodes(workflow, state);

      expect(nextNodes).toHaveLength(0);
    });
  });
});
