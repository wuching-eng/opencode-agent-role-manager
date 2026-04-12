import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WorkflowEngine } from '../../src/workflow/workflow-engine';
import { WorkflowLoader } from '../../src/workflow/workflow-loader';
import { WorkflowPersistence } from '../../src/workflow/workflow-persistence';
import { AgentOrchestrator } from '../../src/workflow/agent-orchestrator';
import { WorkflowVisualizer } from '../../src/workflow/workflow-visualizer';
import type { WorkflowDefinition, WorkflowNode } from '../../src/types';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

describe('Workflow Integration', () => {
  const testDir = '/tmp/test-workflow-integration';
  const workflowsDir = join(testDir, 'workflows');
  const stateDir = join(testDir, 'state');
  
  const mockLogger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  const mockClient = {
    session: {
      create: () => Promise.resolve({ data: { id: 'session-1' } }),
      prompt: () => Promise.resolve()
    }
  };

  beforeAll(() => {
    mkdirSync(testDir, { recursive: true });
    mkdirSync(workflowsDir, { recursive: true });
    mkdirSync(stateDir, { recursive: true });
  });

  afterAll(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('should execute complete workflow lifecycle', async () => {
    // Create workflow definition with dependencies (edges converted to dependencies)
    const workflow: WorkflowDefinition = {
      nodes: [
        { id: 'start', agent: 'default' },
        { id: 'process', agent: 'frontend-dev', dependencies: ['start'] },
        { id: 'end', agent: 'default', dependencies: ['process'] }
      ]
    };

    // Save workflow file
    writeFileSync(
      join(workflowsDir, 'test-integration.json'),
      JSON.stringify(workflow, null, 2)
    );

    // Initialize components
    const loader = new WorkflowLoader(mockLogger as any, workflowsDir);
    const engine = new WorkflowEngine(mockLogger as any);
    const persistence = new WorkflowPersistence(mockLogger as any, stateDir);
    const orchestrator = new AgentOrchestrator(mockClient, mockLogger as any);
    const visualizer = new WorkflowVisualizer();

    // Test 1: Load and validate
    const loaded = loader.load('test-integration');
    expect(loaded).not.toBeNull();
    expect(loaded?.nodes).toHaveLength(3);
    expect(loaded?.nodes[0].id).toBe('start');

    // Test 2: Topological sort
    const order = engine.getExecutionOrder(loaded!);
    expect(order).toEqual(['start', 'process', 'end']);

    // Test 3: Initialize state
    const state = engine.initializeState(loaded!, 'test-instance-1');
    expect(state.instanceId).toBe('test-instance-1');
    expect(state.nodes).toHaveLength(3);
    expect(state.status).toBe('pending');

    // Test 4: Persistence
    await persistence.save(state);
    const loadedState = await persistence.load('test-instance-1');
    expect(loadedState).not.toBeNull();
    expect(loadedState?.instanceId).toBe('test-instance-1');

    // Test 5: Visualization
    const textViz = visualizer.toText(loaded!);
    expect(textViz).toContain('Workflow Visualization');
    expect(textViz).toContain('start');
    expect(textViz).toContain('process');
    expect(textViz).toContain('end');

    // Test 6: Agent orchestration
    const sessionId = await orchestrator.spawnAgent(workflow.nodes[1], { test: true });
    expect(sessionId).toBe('session-1');

    // Test 7: Verify parallel groups
    const parallelGroups = engine.getParallelGroups(loaded!);
    expect(parallelGroups).toHaveLength(3);
    expect(parallelGroups[0]).toEqual(['start']);
    expect(parallelGroups[1]).toEqual(['process']);
    expect(parallelGroups[2]).toEqual(['end']);

    // Test 8: Mermaid visualization
    const mermaidViz = visualizer.toMermaid(loaded!);
    expect(mermaidViz).toContain('graph TD');
    expect(mermaidViz).toContain('start');
    expect(mermaidViz).toContain('process');
  });

  it('should handle complex workflow with parallel execution', async () => {
    const workflow: WorkflowDefinition = {
      nodes: [
        { id: 'start', agent: 'default' },
        { id: 'task-a', agent: 'worker-a', dependencies: ['start'] },
        { id: 'task-b', agent: 'worker-b', dependencies: ['start'] },
        { id: 'task-c', agent: 'worker-c', dependencies: ['start'] },
        { id: 'merge', agent: 'aggregator', dependencies: ['task-a', 'task-b', 'task-c'] },
        { id: 'end', agent: 'default', dependencies: ['merge'] }
      ]
    };

    writeFileSync(
      join(workflowsDir, 'parallel-workflow.json'),
      JSON.stringify(workflow, null, 2)
    );

    const loader = new WorkflowLoader(mockLogger as any, workflowsDir);
    const engine = new WorkflowEngine(mockLogger as any);

    const loaded = loader.load('parallel-workflow');
    expect(loaded).not.toBeNull();

    // Verify execution order respects dependencies
    const order = engine.getExecutionOrder(loaded!);
    expect(order[0]).toBe('start');
    expect(order[order.length - 1]).toBe('end');
    
    // start should come before all others
    expect(order.indexOf('start')).toBeLessThan(order.indexOf('task-a'));
    expect(order.indexOf('start')).toBeLessThan(order.indexOf('task-b'));
    expect(order.indexOf('start')).toBeLessThan(order.indexOf('task-c'));
    
    // tasks should come before merge
    expect(order.indexOf('task-a')).toBeLessThan(order.indexOf('merge'));
    expect(order.indexOf('task-b')).toBeLessThan(order.indexOf('merge'));
    expect(order.indexOf('task-c')).toBeLessThan(order.indexOf('merge'));
    
    // merge should come before end
    expect(order.indexOf('merge')).toBeLessThan(order.indexOf('end'));

    // Verify parallel groups - tasks a, b, c should be in same group
    const parallelGroups = engine.getParallelGroups(loaded!);
    const parallelGroup = parallelGroups.find(g => g.includes('task-a'));
    expect(parallelGroup).toContain('task-a');
    expect(parallelGroup).toContain('task-b');
    expect(parallelGroup).toContain('task-c');
  });

  it('should detect cycles in workflow', async () => {
    const workflow: WorkflowDefinition = {
      nodes: [
        { id: 'a', agent: 'default', dependencies: ['c'] },
        { id: 'b', agent: 'default', dependencies: ['a'] },
        { id: 'c', agent: 'default', dependencies: ['b'] } // Creates cycle: a -> b -> c -> a
      ]
    };

    writeFileSync(
      join(workflowsDir, 'cyclic-workflow.json'),
      JSON.stringify(workflow, null, 2)
    );

    const loader = new WorkflowLoader(mockLogger as any, workflowsDir);
    const engine = new WorkflowEngine(mockLogger as any);

    const loaded = loader.load('cyclic-workflow');
    expect(loaded).not.toBeNull();

    // Should throw error for cycle detection
    expect(() => engine.getExecutionOrder(loaded!)).toThrow('Cycle detected');
  });

  it('should handle workflow with missing dependencies gracefully', async () => {
    const workflow: WorkflowDefinition = {
      nodes: [
        { id: 'start', agent: 'default' },
        { id: 'process', agent: 'worker', dependencies: ['non-existent'] }
      ]
    };

    writeFileSync(
      join(workflowsDir, 'broken-workflow.json'),
      JSON.stringify(workflow, null, 2)
    );

    const loader = new WorkflowLoader(mockLogger as any, workflowsDir);
    const engine = new WorkflowEngine(mockLogger as any);

    const loaded = loader.load('broken-workflow');
    expect(loaded).not.toBeNull();

    // Should throw error for missing dependency
    expect(() => engine.getExecutionOrder(loaded!)).toThrow('Dependency not found');
  });

  it('should list and archive active workflows', async () => {
    const workflow: WorkflowDefinition = {
      nodes: [
        { id: 'single', agent: 'default' }
      ]
    };

    const loader = new WorkflowLoader(mockLogger as any, workflowsDir);
    const engine = new WorkflowEngine(mockLogger as any);
    const persistence = new WorkflowPersistence(mockLogger as any, stateDir);

    // Create multiple workflow instances
    const state1 = engine.initializeState(workflow, 'instance-1');
    const state2 = engine.initializeState(workflow, 'instance-2');
    const state3 = engine.initializeState(workflow, 'instance-3');

    // Modify statuses
    state1.status = 'running';
    state2.status = 'completed';
    state3.status = 'failed';

    // Save all
    await persistence.save(state1);
    await persistence.save(state2);
    await persistence.save(state3);

    // List active (only running, pending should be active)
    const active = await persistence.listActive();
    expect(active).toHaveLength(1);
    expect(active[0].instanceId).toBe('instance-1');

    // Archive running instance
    await persistence.archive('instance-1');
    
    // After archiving, no active instances
    const activeAfterArchive = await persistence.listActive();
    expect(activeAfterArchive).toHaveLength(0);

    // Archived file should exist
    const archived = await persistence.load('instance-1');
    expect(archived).not.toBeNull();
  });
});
