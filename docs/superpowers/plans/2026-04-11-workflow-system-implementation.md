# Workflow System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a declarative workflow system with DAG execution engine, cross-session persistence, and agent orchestration for the Agent Role Manager plugin.

**Architecture:** Build a new Workflow Layer on top of existing Core Layer, including WorkflowEngine for DAG execution, WorkflowLoader for config parsing, WorkflowPersistence for file-based state storage, and AgentOrchestrator for agent lifecycle management with interrupt/resume support.

**Tech Stack:** TypeScript, OpenCode SDK, Directed Acyclic Graph (DAG) algorithms, JSON/YAML parsing, file system persistence

---

## File Structure

### New Files (Workflow Layer)
```
src/workflow/
├── index.ts                      # Public API exports
├── types.ts                      # Workflow type definitions
├── workflow-engine.ts            # DAG execution engine
├── workflow-loader.ts            # Config loading & validation
├── workflow-persistence.ts       # Cross-session state persistence
├── workflow-visualizer.ts        # Text & Mermaid visualization
└── agent-orchestrator.ts         # Agent lifecycle & interruption
```

### New Tool Implementations
```
src/tools/implementations/
├── run-workflow.tool.ts
├── pause-workflow.tool.ts
├── resume-workflow.tool.ts
├── list-workflows.tool.ts
├── get-workflow-status.tool.ts
├── visualize-workflow.tool.ts
├── interrupt-agent.tool.ts
└── resume-agent.tool.ts
```

### Test Files
```
tests/unit/workflow/
├── workflow-engine.test.ts
├── workflow-loader.test.ts
├── workflow-persistence.test.ts
├── workflow-visualizer.test.ts
└── agent-orchestrator.test.ts
```

---

## Phase 1: Core Infrastructure

### Task 1: Workflow Types Definition

**Files:**
- Create: `src/workflow/types.ts`
- Test: `tests/unit/workflow/workflow-types.test.ts`

**Purpose:** Define all TypeScript interfaces for workflow system.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/workflow-types.test.ts
import { describe, it, expect } from 'vitest';
import type { WorkflowDefinition, WorkflowNode, WorkflowEdge } from '../../src/workflow/types';

describe('Workflow Types', () => {
  it('should define workflow structure', () => {
    const workflow: WorkflowDefinition = {
      id: 'test-workflow',
      name: 'Test Workflow',
      version: '1.0.0',
      nodes: [],
      edges: []
    };
    expect(workflow.id).toBe('test-workflow');
  });

  it('should define node with all properties', () => {
    const node: WorkflowNode = {
      id: 'node-1',
      agent: 'frontend-dev',
      action: 'execute',
      timeout: 300,
      interruptible: true
    };
    expect(node.agent).toBe('frontend-dev');
  });

  it('should define edge with conditions', () => {
    const edge: WorkflowEdge = {
      from: 'node-1',
      to: 'node-2',
      condition: 'output.status === "success"'
    };
    expect(edge.from).toBe('node-1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-types.test.ts`

Expected: FAIL with "Cannot find module"

- [ ] **Step 3: Create types file**

```typescript
// src/workflow/types.ts

export interface WorkflowDefinition {
  id: string;
  name: string;
  description?: string;
  version: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  loops?: WorkflowLoop[];
  config?: WorkflowConfig;
}

export interface WorkflowNode {
  id: string;
  agent: string;
  action: string;
  name?: string;
  description?: string;
  task?: {
    type?: string;
    description?: string;
    params?: Record<string, any>;
  };
  timeout?: number;
  retries?: number;
  parallel?: boolean;
  interruptible?: boolean;
  output?: {
    save_to?: string;
    condition?: string;
  };
}

export interface WorkflowEdge {
  from: string;
  to: string | string[];
  condition?: string;
}

export interface WorkflowLoop {
  node_id: string;
  condition: string;
  target: string;
  max_iterations: number;
  cooldown?: number;
}

export interface WorkflowConfig {
  default_timeout: number;
  max_parallel: number;
  persistence_enabled: boolean;
  auto_resume: boolean;
  on_error: 'stop' | 'continue' | 'retry';
}

export interface WorkflowState {
  workflow_id: string;
  instance_id: string;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  started_at: number;
  completed_at?: number;
  current_node?: string;
  node_states: Map<string, NodeState>;
  context: Record<string, any>;
  loop_counters: Map<string, number>;
  execution_log: ExecutionLogEntry[];
}

export interface NodeState {
  node_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  agent_id?: string;
  session_id?: string;
  started_at?: number;
  completed_at?: number;
  output?: any;
  error?: string;
  retries_left: number;
}

export interface ExecutionLogEntry {
  timestamp: number;
  node_id: string;
  event: 'started' | 'completed' | 'failed' | 'interrupted' | 'resumed';
  details?: any;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-types.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/types.ts tests/unit/workflow/workflow-types.test.ts
git commit -m "feat(workflow): add workflow type definitions

- Define WorkflowDefinition, WorkflowNode, WorkflowEdge interfaces
- Define WorkflowState, NodeState, ExecutionLogEntry interfaces
- Include support for loops, conditions, and configuration"
```

---

### Task 2: Workflow Engine (DAG Execution)

**Files:**
- Create: `src/workflow/workflow-engine.ts`
- Test: `tests/unit/workflow/workflow-engine.test.ts`

**Purpose:** Implement DAG execution with topological sorting and parallel execution.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/workflow-engine.test.ts
import { describe, it, expect } from 'vitest';
import { WorkflowEngine } from '../../src/workflow/workflow-engine';
import type { WorkflowDefinition } from '../../src/workflow/types';

describe('WorkflowEngine', () => {
  const mockLogger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  it('should compute topological sort for simple workflow', () => {
    const workflow: WorkflowDefinition = {
      id: 'simple',
      name: 'Simple',
      version: '1.0',
      nodes: [
        { id: 'a', agent: 'default', action: 'execute' },
        { id: 'b', agent: 'default', action: 'execute' },
        { id: 'c', agent: 'default', action: 'execute' }
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' }
      ]
    };

    const engine = new WorkflowEngine(mockLogger as any);
    const order = engine.getExecutionOrder(workflow);
    
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('should detect cycles in workflow', () => {
    const workflow: WorkflowDefinition = {
      id: 'cyclic',
      name: 'Cyclic',
      version: '1.0',
      nodes: [
        { id: 'a', agent: 'default', action: 'execute' },
        { id: 'b', agent: 'default', action: 'execute' }
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' }
      ]
    };

    const engine = new WorkflowEngine(mockLogger as any);
    
    expect(() => engine.getExecutionOrder(workflow)).toThrow('Cycle detected');
  });

  it('should identify parallel nodes', () => {
    const workflow: WorkflowDefinition = {
      id: 'parallel',
      name: 'Parallel',
      version: '1.0',
      nodes: [
        { id: 'start', agent: 'default', action: 'execute' },
        { id: 'a', agent: 'frontend', action: 'execute', parallel: true },
        { id: 'b', agent: 'backend', action: 'execute', parallel: true },
        { id: 'end', agent: 'default', action: 'execute' }
      ],
      edges: [
        { from: 'start', to: ['a', 'b'] },
        { from: 'a', to: 'end' },
        { from: 'b', to: 'end' }
      ]
    };

    const engine = new WorkflowEngine(mockLogger as any);
    const parallelGroups = engine.getParallelGroups(workflow);
    
    expect(parallelGroups).toContainEqual(['a', 'b']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-engine.test.ts`

Expected: FAIL - WorkflowEngine not defined

- [ ] **Step 3: Implement WorkflowEngine**

```typescript
// src/workflow/workflow-engine.ts
import type { 
  WorkflowDefinition, 
  WorkflowState, 
  NodeState,
  ExecutionLogEntry 
} from './types';
import type { Logger } from '../logger';

export class WorkflowEngine {
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * Compute topological sort of workflow nodes (Kahn's algorithm)
   */
  getExecutionOrder(workflow: WorkflowDefinition): string[] {
    const { nodes, edges } = workflow;
    const nodeIds = new Set(nodes.map(n => n.id));
    
    // Build adjacency list and in-degree count
    const adjacency = new Map<string, string[]>();
    const inDegree = new Map<string, number>();
    
    // Initialize
    for (const node of nodes) {
      adjacency.set(node.id, []);
      inDegree.set(node.id, 0);
    }
    
    // Build graph
    for (const edge of edges) {
      const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
      for (const target of targets) {
        if (!nodeIds.has(target)) {
          throw new Error(`Edge references non-existent node: ${target}`);
        }
        adjacency.get(edge.from)!.push(target);
        inDegree.set(target, (inDegree.get(target) || 0) + 1);
      }
    }
    
    // Kahn's algorithm
    const queue: string[] = [];
    const result: string[] = [];
    
    // Start with nodes having no dependencies
    for (const [nodeId, degree] of inDegree.entries()) {
      if (degree === 0) {
        queue.push(nodeId);
      }
    }
    
    while (queue.length > 0) {
      const nodeId = queue.shift()!;
      result.push(nodeId);
      
      for (const neighbor of adjacency.get(nodeId) || []) {
        const newDegree = (inDegree.get(neighbor) || 0) - 1;
        inDegree.set(neighbor, newDegree);
        
        if (newDegree === 0) {
          queue.push(neighbor);
        }
      }
    }
    
    // Check for cycles
    if (result.length !== nodes.length) {
      throw new Error('Cycle detected in workflow');
    }
    
    return result;
  }

  /**
   * Get groups of nodes that can execute in parallel
   */
  getParallelGroups(workflow: WorkflowDefinition): string[][] {
    const order = this.getExecutionOrder(workflow);
    const groups: string[][] = [];
    
    // Group consecutive nodes with no dependencies between them
    let currentGroup: string[] = [];
    
    for (const nodeId of order) {
      const node = workflow.nodes.find(n => n.id === nodeId);
      if (node?.parallel && currentGroup.length > 0) {
        currentGroup.push(nodeId);
      } else {
        if (currentGroup.length > 0) {
          groups.push([...currentGroup]);
        }
        currentGroup = [nodeId];
      }
    }
    
    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }
    
    return groups;
  }

  /**
   * Initialize workflow state
   */
  initializeState(workflow: WorkflowDefinition, instanceId: string): WorkflowState {
    const nodeStates = new Map<string, NodeState>();
    
    for (const node of workflow.nodes) {
      nodeStates.set(node.id, {
        node_id: node.id,
        status: 'pending',
        retries_left: node.retries || 0
      });
    }
    
    return {
      workflow_id: workflow.id,
      instance_id,
      status: 'pending',
      started_at: Date.now(),
      node_states: nodeStates,
      context: {},
      loop_counters: new Map(),
      execution_log: []
    };
  }

  /**
   * Check if all dependencies are satisfied
   */
  canExecute(nodeId: string, workflow: WorkflowDefinition, state: WorkflowState): boolean {
    // Find all edges pointing to this node
    const dependencies = workflow.edges
      .filter(edge => {
        const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
        return targets.includes(nodeId);
      })
      .map(edge => edge.from);
    
    // Check if all dependencies are completed
    for (const depId of dependencies) {
      const depState = state.node_states.get(depId);
      if (!depState || depState.status !== 'completed') {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Get next executable nodes
   */
  getNextNodes(workflow: WorkflowDefinition, state: WorkflowState): string[] {
    const next: string[] = [];
    
    for (const node of workflow.nodes) {
      const nodeState = state.node_states.get(node.id);
      if (nodeState?.status === 'pending' && this.canExecute(node.id, workflow, state)) {
        next.push(node.id);
      }
    }
    
    return next;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-engine.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/workflow-engine.ts tests/unit/workflow/workflow-engine.test.ts
git commit -m "feat(workflow): implement DAG execution engine

- Add WorkflowEngine class with topological sort (Kahn's algorithm)
- Support cycle detection in workflow graphs
- Implement parallel group identification
- Add state initialization and dependency checking"
```

---

### Task 3: Workflow Loader

**Files:**
- Create: `src/workflow/workflow-loader.ts`
- Test: `tests/unit/workflow/workflow-loader.test.ts`

**Purpose:** Load and validate workflow definitions from JSON/YAML files.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/workflow-loader.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { WorkflowLoader } from '../../src/workflow/workflow-loader';
import type { Logger } from '../../src/logger';

describe('WorkflowLoader', () => {
  let loader: WorkflowLoader;
  const mockLogger: Logger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  beforeEach(() => {
    loader = new WorkflowLoader(mockLogger, '/tmp/workflows');
  });

  it('should validate workflow structure', () => {
    const validWorkflow = {
      id: 'test',
      name: 'Test',
      version: '1.0',
      nodes: [{ id: 'a', agent: 'default', action: 'execute' }],
      edges: []
    };

    expect(() => loader.validate(validWorkflow)).not.toThrow();
  });

  it('should reject workflow without id', () => {
    const invalidWorkflow = {
      name: 'Test',
      version: '1.0',
      nodes: [],
      edges: []
    };

    expect(() => loader.validate(invalidWorkflow)).toThrow('Missing required field: id');
  });

  it('should reject duplicate node ids', () => {
    const invalidWorkflow = {
      id: 'test',
      name: 'Test',
      version: '1.0',
      nodes: [
        { id: 'a', agent: 'default', action: 'execute' },
        { id: 'a', agent: 'default', action: 'execute' }
      ],
      edges: []
    };

    expect(() => loader.validate(invalidWorkflow)).toThrow('Duplicate node id: a');
  });

  it('should reject edges referencing non-existent nodes', () => {
    const invalidWorkflow = {
      id: 'test',
      name: 'Test',
      version: '1.0',
      nodes: [{ id: 'a', agent: 'default', action: 'execute' }],
      edges: [{ from: 'a', to: 'nonexistent' }]
    };

    expect(() => loader.validate(invalidWorkflow)).toThrow('Edge references non-existent node');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-loader.test.ts`

Expected: FAIL - WorkflowLoader not defined

- [ ] **Step 3: Implement WorkflowLoader**

```typescript
// src/workflow/workflow-loader.ts
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, extname } from 'path';
import type { WorkflowDefinition } from './types';
import type { Logger } from '../logger';

export class WorkflowLoader {
  private logger: Logger;
  private workflowsDir: string;

  constructor(logger: Logger, workflowsDir: string) {
    this.logger = logger;
    this.workflowsDir = workflowsDir;
  }

  /**
   * Load all workflow definitions from directory
   */
  loadAll(): WorkflowDefinition[] {
    if (!existsSync(this.workflowsDir)) {
      this.logger.warn('Workflows directory does not exist', { path: this.workflowsDir });
      return [];
    }

    const files = readdirSync(this.workflowsDir);
    const workflows: WorkflowDefinition[] = [];

    for (const file of files) {
      const ext = extname(file).toLowerCase();
      if (ext === '.json' || ext === '.yaml' || ext === '.yml') {
        try {
          const workflow = this.loadFromFile(join(this.workflowsDir, file));
          workflows.push(workflow);
        } catch (error) {
          this.logger.error('Failed to load workflow', { file, error: (error as Error).message });
        }
      }
    }

    return workflows;
  }

  /**
   * Load single workflow by ID
   */
  load(id: string): WorkflowDefinition | null {
    const paths = [
      join(this.workflowsDir, `${id}.json`),
      join(this.workflowsDir, `${id}.yaml`),
      join(this.workflowsDir, `${id}.yml`)
    ];

    for (const path of paths) {
      if (existsSync(path)) {
        return this.loadFromFile(path);
      }
    }

    return null;
  }

  /**
   * Load workflow from file
   */
  loadFromFile(filePath: string): WorkflowDefinition {
    const content = readFileSync(filePath, 'utf-8');
    const ext = extname(filePath).toLowerCase();
    
    let workflow: any;
    
    if (ext === '.json') {
      workflow = JSON.parse(content);
    } else if (ext === '.yaml' || ext === '.yml') {
      // Simple YAML parser for basic cases
      workflow = this.parseYaml(content);
    } else {
      throw new Error(`Unsupported file format: ${ext}`);
    }

    this.validate(workflow);
    
    this.logger.info('Workflow loaded', { 
      id: workflow.id, 
      name: workflow.name,
      path: filePath 
    });

    return workflow as WorkflowDefinition;
  }

  /**
   * Validate workflow structure
   */
  validate(workflow: any): void {
    // Required fields
    if (!workflow.id) {
      throw new Error('Missing required field: id');
    }
    if (!workflow.name) {
      throw new Error('Missing required field: name');
    }
    if (!workflow.version) {
      throw new Error('Missing required field: version');
    }
    if (!Array.isArray(workflow.nodes)) {
      throw new Error('Missing or invalid field: nodes (must be array)');
    }
    if (!Array.isArray(workflow.edges)) {
      throw new Error('Missing or invalid field: edges (must be array)');
    }

    // Validate nodes
    const nodeIds = new Set<string>();
    for (const node of workflow.nodes) {
      if (!node.id) {
        throw new Error('Node missing required field: id');
      }
      if (nodeIds.has(node.id)) {
        throw new Error(`Duplicate node id: ${node.id}`);
      }
      if (!node.agent) {
        throw new Error(`Node ${node.id} missing required field: agent`);
      }
      if (!node.action) {
        throw new Error(`Node ${node.id} missing required field: action`);
      }
      nodeIds.add(node.id);
    }

    // Validate edges
    for (const edge of workflow.edges) {
      if (!edge.from) {
        throw new Error('Edge missing required field: from');
      }
      if (!edge.to) {
        throw new Error('Edge missing required field: to');
      }
      
      // Check that 'from' node exists
      if (!nodeIds.has(edge.from)) {
        throw new Error(`Edge references non-existent node: ${edge.from}`);
      }
      
      // Check that 'to' node(s) exist
      const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
      for (const target of targets) {
        if (!nodeIds.has(target)) {
          throw new Error(`Edge references non-existent node: ${target}`);
        }
      }
    }

    // Validate loops if present
    if (workflow.loops) {
      for (const loop of workflow.loops) {
        if (!loop.node_id) {
          throw new Error('Loop missing required field: node_id');
        }
        if (!loop.target) {
          throw new Error('Loop missing required field: target');
        }
        if (!nodeIds.has(loop.node_id)) {
          throw new Error(`Loop references non-existent node: ${loop.node_id}`);
        }
        if (!nodeIds.has(loop.target)) {
          throw new Error(`Loop references non-existent node: ${loop.target}`);
        }
      }
    }
  }

  /**
   * Simple YAML parser
   */
  private parseYaml(content: string): any {
    // For now, use a simple approach
    // In production, you'd use a proper YAML library
    try {
      // Try JSON.parse first (YAML is a superset of JSON)
      return JSON.parse(content);
    } catch {
      throw new Error('YAML parsing not implemented. Please use JSON format.');
    }
  }
}

/**
 * Create workflow loader instance
 */
export function createWorkflowLoader(logger: Logger, workflowsDir: string): WorkflowLoader {
  return new WorkflowLoader(logger, workflowsDir);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-loader.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/workflow-loader.ts tests/unit/workflow/workflow-loader.test.ts
git commit -m "feat(workflow): add workflow loader

- Load workflow definitions from JSON files
- Validate workflow structure and integrity
- Check for duplicate nodes and invalid edges
- Support loading all workflows from directory"
```

---

## Phase 2: Persistence & Orchestration

### Task 4: Workflow Persistence

**Files:**
- Create: `src/workflow/workflow-persistence.ts`
- Test: `tests/unit/workflow/workflow-persistence.test.ts`

**Purpose:** Save and load workflow state across sessions.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/workflow-persistence.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { WorkflowPersistence } from '../../src/workflow/workflow-persistence';
import type { WorkflowState } from '../../src/workflow/types';
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';

describe('WorkflowPersistence', () => {
  const testDir = '/tmp/test-workflow-state';
  let persistence: WorkflowPersistence;
  const mockLogger: any = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
    persistence = new WorkflowPersistence(mockLogger, testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('should save workflow state', async () => {
    const state: WorkflowState = {
      workflow_id: 'test-workflow',
      instance_id: 'instance-1',
      status: 'running',
      started_at: Date.now(),
      current_node: 'node-1',
      node_states: new Map([['node-1', { node_id: 'node-1', status: 'running', retries_left: 0 }]]),
      context: { key: 'value' },
      loop_counters: new Map(),
      execution_log: []
    };

    await persistence.save(state);
    const loaded = await persistence.load('instance-1');
    
    expect(loaded).not.toBeNull();
    expect(loaded?.workflow_id).toBe('test-workflow');
    expect(loaded?.instance_id).toBe('instance-1');
    expect(loaded?.status).toBe('running');
  });

  it('should list active workflows', async () => {
    const state1: WorkflowState = {
      workflow_id: 'workflow-1',
      instance_id: 'instance-1',
      status: 'running',
      started_at: Date.now(),
      node_states: new Map(),
      context: {},
      loop_counters: new Map(),
      execution_log: []
    };

    const state2: WorkflowState = {
      workflow_id: 'workflow-2',
      instance_id: 'instance-2',
      status: 'completed',
      started_at: Date.now(),
      completed_at: Date.now(),
      node_states: new Map(),
      context: {},
      loop_counters: new Map(),
      execution_log: []
    };

    await persistence.save(state1);
    await persistence.save(state2);

    const active = await persistence.listActive();
    expect(active.length).toBe(1);
    expect(active[0].instance_id).toBe('instance-1');
  });

  it('should archive completed workflow', async () => {
    const state: WorkflowState = {
      workflow_id: 'test',
      instance_id: 'instance-1',
      status: 'completed',
      started_at: Date.now(),
      node_states: new Map(),
      context: {},
      loop_counters: new Map(),
      execution_log: []
    };

    await persistence.save(state);
    await persistence.archive('instance-1');

    const active = await persistence.listActive();
    expect(active.length).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-persistence.test.ts`

Expected: FAIL - WorkflowPersistence not defined

- [ ] **Step 3: Implement WorkflowPersistence**

```typescript
// src/workflow/workflow-persistence.ts
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, renameSync } from 'fs';
import { join } from 'path';
import type { WorkflowState } from './types';
import type { Logger } from '../logger';

export class WorkflowPersistence {
  private logger: Logger;
  private stateDir: string;
  private archiveDir: string;

  constructor(logger: Logger, stateDir: string) {
    this.logger = logger;
    this.stateDir = stateDir;
    this.archiveDir = join(stateDir, 'archive');
    
    // Ensure directories exist
    mkdirSync(this.stateDir, { recursive: true });
    mkdirSync(this.archiveDir, { recursive: true });
  }

  /**
   * Save workflow state to file
   */
  async save(state: WorkflowState): Promise<void> {
    const filePath = this.getStateFilePath(state.instance_id);
    
    // Convert Map to plain object for serialization
    const serialized = {
      ...state,
      node_states: Object.fromEntries(state.node_states),
      loop_counters: Object.fromEntries(state.loop_counters)
    };
    
    try {
      writeFileSync(filePath, JSON.stringify(serialized, null, 2));
      this.logger.debug('Workflow state saved', { 
        instanceId: state.instance_id,
        path: filePath 
      });
    } catch (error) {
      this.logger.error('Failed to save workflow state', { 
        instanceId: state.instance_id,
        error: (error as Error).message 
      });
      throw error;
    }
  }

  /**
   * Load workflow state from file
   */
  async load(instanceId: string): Promise<WorkflowState | null> {
    const filePath = this.getStateFilePath(instanceId);
    
    if (!existsSync(filePath)) {
      return null;
    }
    
    try {
      const content = readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(content);
      
      // Convert plain objects back to Maps
      const state: WorkflowState = {
        ...parsed,
        node_states: new Map(Object.entries(parsed.node_states || {})),
        loop_counters: new Map(Object.entries(parsed.loop_counters || {}))
      };
      
      this.logger.debug('Workflow state loaded', { instanceId });
      return state;
    } catch (error) {
      this.logger.error('Failed to load workflow state', { 
        instanceId,
        error: (error as Error).message 
      });
      return null;
    }
  }

  /**
   * List all active (non-archived) workflows
   */
  async listActive(): Promise<WorkflowState[]> {
    const states: WorkflowState[] = [];
    
    try {
      const files = readdirSync(this.stateDir);
      
      for (const file of files) {
        if (file.endsWith('.json') && !file.startsWith('archive')) {
          const instanceId = file.replace('.json', '');
          const state = await this.load(instanceId);
          if (state && state.status !== 'completed' && state.status !== 'failed') {
            states.push(state);
          }
        }
      }
    } catch (error) {
      this.logger.error('Failed to list active workflows', { error: (error as Error).message });
    }
    
    return states;
  }

  /**
   * Archive a completed workflow
   */
  async archive(instanceId: string): Promise<void> {
    const sourcePath = this.getStateFilePath(instanceId);
    const targetPath = join(this.archiveDir, `${instanceId}.json`);
    
    if (!existsSync(sourcePath)) {
      this.logger.warn('Cannot archive: state file not found', { instanceId });
      return;
    }
    
    try {
      renameSync(sourcePath, targetPath);
      this.logger.info('Workflow archived', { instanceId });
    } catch (error) {
      this.logger.error('Failed to archive workflow', { 
        instanceId,
        error: (error as Error).message 
      });
      throw error;
    }
  }

  /**
   * Get state file path
   */
  private getStateFilePath(instanceId: string): string {
    return join(this.stateDir, `${instanceId}.json`);
  }
}

/**
 * Create workflow persistence instance
 */
export function createWorkflowPersistence(logger: Logger, stateDir: string): WorkflowPersistence {
  return new WorkflowPersistence(logger, stateDir);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-persistence.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/workflow-persistence.ts tests/unit/workflow/workflow-persistence.test.ts
git commit -m "feat(workflow): add workflow persistence

- Save workflow state to JSON files
- Load state with proper Map reconstruction
- List active workflows
- Archive completed workflows"
```

---

### Task 5: Agent Orchestrator

**Files:**
- Create: `src/workflow/agent-orchestrator.ts`
- Test: `tests/unit/workflow/agent-orchestrator.test.ts`

**Purpose:** Manage agent lifecycle with support for interruption and resumption.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/agent-orchestrator.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { AgentOrchestrator, AgentState } from '../../src/workflow/agent-orchestrator';

describe('AgentOrchestrator', () => {
  let orchestrator: AgentOrchestrator;
  const mockClient: any = {
    session: {
      create: () => Promise.resolve({ data: { id: 'session-1' } }),
      prompt: () => Promise.resolve()
    }
  };
  const mockLogger: any = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  beforeEach(() => {
    orchestrator = new AgentOrchestrator(mockClient, mockLogger);
  });

  it('should spawn agent with context', async () => {
    const node: any = {
      id: 'node-1',
      agent: 'frontend-dev',
      task: { description: 'Create component' }
    };

    const sessionId = await orchestrator.spawnAgent(node, { project: 'test' });
    
    expect(sessionId).toBe('session-1');
    
    const state = orchestrator.getAgentState(sessionId);
    expect(state).not.toBeNull();
    expect(state?.node_id).toBe('node-1');
    expect(state?.agent_id).toBe('frontend-dev');
  });

  it('should interrupt agent and save context', async () => {
    const node: any = {
      id: 'node-1',
      agent: 'frontend-dev',
      task: { description: 'Create component' }
    };

    const sessionId = await orchestrator.spawnAgent(node, {});
    await orchestrator.interruptAgent(sessionId);

    const state = orchestrator.getAgentState(sessionId);
    expect(state?.status).toBe('interrupted');
    expect(state?.interrupted_at).toBeDefined();
    expect(state?.saved_context).toBeDefined();
  });

  it('should resume interrupted agent', async () => {
    const node: any = {
      id: 'node-1',
      agent: 'frontend-dev'
    };

    const sessionId = await orchestrator.spawnAgent(node, {});
    await orchestrator.interruptAgent(sessionId);
    await orchestrator.resumeAgent(sessionId);

    const state = orchestrator.getAgentState(sessionId);
    expect(state?.status).toBe('running');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/agent-orchestrator.test.ts`

Expected: FAIL - AgentOrchestrator not defined

- [ ] **Step 3: Implement AgentOrchestrator**

```typescript
// src/workflow/agent-orchestrator.ts
import type { WorkflowNode } from './types';
import type { Logger } from '../logger';

export interface AgentState {
  session_id: string;
  node_id: string;
  agent_id: string;
  status: 'running' | 'interrupted' | 'completed' | 'failed';
  started_at: number;
  interrupted_at?: number;
  resumed_at?: number;
  completed_at?: number;
  saved_context?: any;
  output?: any;
  error?: string;
}

export class AgentOrchestrator {
  private client: any;
  private logger: Logger;
  private agents: Map<string, AgentState> = new Map();

  constructor(client: any, logger: Logger) {
    this.client = client;
    this.logger = logger;
  }

  /**
   * Spawn a new agent for workflow node execution
   */
  async spawnAgent(node: WorkflowNode, context: Record<string, any>): Promise<string> {
    this.logger.info('Spawning agent', { nodeId: node.id, agent: node.agent });

    try {
      // Create sub-agent session
      const session = await this.client.session.create({
        body: {
          title: `Workflow Node: ${node.id}`,
          metadata: {
            workflow_node_id: node.id,
            workflow_agent: node.agent,
            workflow_context: context
          }
        }
      });

      const sessionId = session.data.id;

      // Track agent state
      const agentState: AgentState = {
        session_id: sessionId,
        node_id: node.id,
        agent_id: node.agent,
        status: 'running',
        started_at: Date.now()
      };

      this.agents.set(sessionId, agentState);

      // Send task prompt
      const taskPrompt = this.buildTaskPrompt(node, context);
      if (taskPrompt) {
        await this.client.session.prompt({
          path: { id: sessionId },
          body: {
            noReply: true,
            parts: [{ type: 'text', text: taskPrompt }]
          }
        });
      }

      this.logger.info('Agent spawned successfully', { sessionId, nodeId: node.id });
      return sessionId;

    } catch (error) {
      this.logger.error('Failed to spawn agent', { 
        nodeId: node.id,
        error: (error as Error).message 
      });
      throw error;
    }
  }

  /**
   * Interrupt running agent
   */
  async interruptAgent(sessionId: string): Promise<void> {
    const state = this.agents.get(sessionId);
    
    if (!state) {
      this.logger.warn('Cannot interrupt: agent not found', { sessionId });
      return;
    }

    if (state.status !== 'running') {
      this.logger.warn('Cannot interrupt: agent not running', { sessionId, status: state.status });
      return;
    }

    this.logger.info('Interrupting agent', { sessionId, nodeId: state.node_id });

    // Save current context
    state.saved_context = {
      timestamp: Date.now(),
      node_id: state.node_id,
      agent_id: state.agent_id,
      partial_output: state.output
    };

    state.status = 'interrupted';
    state.interrupted_at = Date.now();

    // In real implementation, you'd send interrupt signal to OpenCode
    // For now, we just mark it as interrupted
    this.logger.info('Agent interrupted', { sessionId });
  }

  /**
   * Resume interrupted agent
   */
  async resumeAgent(sessionId: string): Promise<void> {
    const state = this.agents.get(sessionId);
    
    if (!state) {
      this.logger.warn('Cannot resume: agent not found', { sessionId });
      return;
    }

    if (state.status !== 'interrupted') {
      this.logger.warn('Cannot resume: agent not interrupted', { sessionId, status: state.status });
      return;
    }

    this.logger.info('Resuming agent', { sessionId, nodeId: state.node_id });

    // Restore context and continue
    state.status = 'running';
    state.resumed_at = Date.now();

    // Send resume prompt
    const resumePrompt = this.buildResumePrompt(state);
    await this.client.session.prompt({
      path: { id: sessionId },
      body: {
        noReply: true,
        parts: [{ type: 'text', text: resumePrompt }]
      }
    });

    this.logger.info('Agent resumed', { sessionId });
  }

  /**
   * Terminate agent
   */
  async terminateAgent(sessionId: string): Promise<void> {
    const state = this.agents.get(sessionId);
    
    if (!state) {
      return;
    }

    this.logger.info('Terminating agent', { sessionId, nodeId: state.node_id });

    state.status = 'failed';
    state.error = 'Terminated by orchestrator';

    // In real implementation, close the session
    this.agents.delete(sessionId);
  }

  /**
   * Get agent state
   */
  getAgentState(sessionId: string): AgentState | null {
    return this.agents.get(sessionId) || null;
  }

  /**
   * Mark agent as completed
   */
  markCompleted(sessionId: string, output: any): void {
    const state = this.agents.get(sessionId);
    if (state) {
      state.status = 'completed';
      state.completed_at = Date.now();
      state.output = output;
    }
  }

  /**
   * Mark agent as failed
   */
  markFailed(sessionId: string, error: string): void {
    const state = this.agents.get(sessionId);
    if (state) {
      state.status = 'failed';
      state.error = error;
    }
  }

  /**
   * Build task prompt
   */
  private buildTaskPrompt(node: WorkflowNode, context: Record<string, any>): string {
    let prompt = `Task: ${node.action}\n\n`;
    
    if (node.description) {
      prompt += `Description: ${node.description}\n\n`;
    }
    
    if (node.task?.description) {
      prompt += `Details: ${node.task.description}\n\n`;
    }
    
    if (Object.keys(context).length > 0) {
      prompt += `Context: ${JSON.stringify(context, null, 2)}\n\n`;
    }
    
    prompt += 'Please begin execution.';
    
    return prompt;
  }

  /**
   * Build resume prompt
   */
  private buildResumePrompt(state: AgentState): string {
    let prompt = 'Task resumed after interruption.\n\n';
    
    if (state.saved_context?.partial_output) {
      prompt += `Previous progress: ${JSON.stringify(state.saved_context.partial_output)}\n\n`;
    }
    
    prompt += 'Please continue from where you left off.';
    
    return prompt;
  }
}

/**
 * Create agent orchestrator instance
 */
export function createAgentOrchestrator(client: any, logger: Logger): AgentOrchestrator {
  return new AgentOrchestrator(client, logger);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/agent-orchestrator.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/agent-orchestrator.ts tests/unit/workflow/agent-orchestrator.test.ts
git commit -m "feat(workflow): add agent orchestrator

- Spawn agents for workflow node execution
- Interrupt and resume agent execution
- Save and restore context on interruption
- Track agent lifecycle and state"
```

---

## Phase 3: Visualization & Tools

### Task 6: Workflow Visualizer

**Files:**
- Create: `src/workflow/workflow-visualizer.ts`
- Test: `tests/unit/workflow/workflow-visualizer.test.ts`

**Purpose:** Generate text and Mermaid diagrams of workflows.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/workflow/workflow-visualizer.test.ts
import { describe, it, expect } from 'vitest';
import { WorkflowVisualizer } from '../../src/workflow/workflow-visualizer';
import type { WorkflowDefinition } from '../../src/workflow/types';

describe('WorkflowVisualizer', () => {
  const visualizer = new WorkflowVisualizer();
  
  const simpleWorkflow: WorkflowDefinition = {
    id: 'simple',
    name: 'Simple Workflow',
    version: '1.0',
    nodes: [
      { id: 'start', agent: 'default', action: 'execute', name: 'Start' },
      { id: 'process', agent: 'default', action: 'process', name: 'Process' },
      { id: 'end', agent: 'default', action: 'complete', name: 'End' }
    ],
    edges: [
      { from: 'start', to: 'process' },
      { from: 'process', to: 'end' }
    ]
  };

  it('should generate text visualization', () => {
    const text = visualizer.toText(simpleWorkflow);
    
    expect(text).toContain('Simple Workflow');
    expect(text).toContain('[start]');
    expect(text).toContain('→ [process]');
    expect(text).toContain('→ [end]');
  });

  it('should generate Mermaid diagram', () => {
    const mermaid = visualizer.toMermaid(simpleWorkflow);
    
    expect(mermaid).toContain('graph TD');
    expect(mermaid).toContain('start[');
    expect(mermaid).toContain('start --> process');
    expect(mermaid).toContain('process --> end');
  });

  it('should handle parallel branches', () => {
    const parallelWorkflow: WorkflowDefinition = {
      id: 'parallel',
      name: 'Parallel',
      version: '1.0',
      nodes: [
        { id: 'start', agent: 'default', action: 'execute' },
        { id: 'a', agent: 'frontend', action: 'implement', parallel: true },
        { id: 'b', agent: 'backend', action: 'implement', parallel: true },
        { id: 'end', agent: 'default', action: 'complete' }
      ],
      edges: [
        { from: 'start', to: ['a', 'b'] },
        { from: 'a', to: 'end' },
        { from: 'b', to: 'end' }
      ]
    };

    const text = visualizer.toText(parallelWorkflow);
    expect(text).toContain('Parallel');
    
    const mermaid = visualizer.toMermaid(parallelWorkflow);
    expect(mermaid).toContain('a[');
    expect(mermaid).toContain('b[');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-visualizer.test.ts`

Expected: FAIL - WorkflowVisualizer not defined

- [ ] **Step 3: Implement WorkflowVisualizer**

```typescript
// src/workflow/workflow-visualizer.ts
import type { WorkflowDefinition, WorkflowNode, WorkflowEdge } from './types';

export class WorkflowVisualizer {
  /**
   * Generate text-based workflow diagram
   */
  toText(workflow: WorkflowDefinition): string {
    const lines: string[] = [];
    
    // Header
    lines.push(workflow.name);
    lines.push('='.repeat(workflow.name.length));
    lines.push('');
    
    if (workflow.description) {
      lines.push(workflow.description);
      lines.push('');
    }
    
    // Build execution order
    const order = this.getExecutionOrder(workflow);
    
    // Generate diagram
    for (let i = 0; i < order.length; i++) {
      const nodeId = order[i];
      const node = workflow.nodes.find(n => n.id === nodeId)!;
      
      lines.push(this.formatNode(node));
      
      // Show outgoing edges
      const outgoing = workflow.edges.filter(e => e.from === nodeId);
      for (const edge of outgoing) {
        const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
        for (const target of targets) {
          lines.push(`  ↳ ${edge.condition ? `[${edge.condition}] ` : ''}→ [${target}]`);
        }
      }
      
      lines.push('');
    }
    
    return lines.join('\n');
  }

  /**
   * Generate Mermaid diagram
   */
  toMermaid(workflow: WorkflowDefinition): string {
    const lines: string[] = [];
    
    lines.push('```mermaid');
    lines.push('graph TD');
    lines.push('');
    
    // Define nodes
    for (const node of workflow.nodes) {
      const label = this.escapeMermaid(`${node.name || node.id}<br/>${node.agent}`);
      lines.push(`    ${node.id}[${label}]`);
    }
    
    lines.push('');
    
    // Define edges
    for (const edge of workflow.edges) {
      const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
      for (const target of targets) {
        let edgeStr = `    ${edge.from} -->`;
        if (edge.condition) {
          edgeStr += `|${this.escapeMermaid(edge.condition)}|`;
        }
        edgeStr += ` ${target}`;
        lines.push(edgeStr);
      }
    }
    
    // Add loop edges
    if (workflow.loops) {
      lines.push('');
      for (const loop of workflow.loops) {
        lines.push(`    ${loop.node_id} -.->|${loop.condition}<br/>max: ${loop.max_iterations}| ${loop.target}`);
      }
    }
    
    lines.push('```');
    
    return lines.join('\n');
  }

  /**
   * Format node for text display
   */
  private formatNode(node: WorkflowNode): string {
    let str = `[${node.id}]`;
    
    if (node.name) {
      str += ` ${node.name}`;
    }
    
    str += ` (${node.agent})`;
    
    if (node.parallel) {
      str += ' [PARALLEL]';
    }
    
    if (node.interruptible) {
      str += ' [INTERRUPTABLE]';
    }
    
    return str;
  }

  /**
   * Get execution order (simplified topological sort)
   */
  private getExecutionOrder(workflow: WorkflowDefinition): string[] {
    const visited = new Set<string>();
    const order: string[] = [];
    
    const visit = (nodeId: string) => {
      if (visited.has(nodeId)) return;
      
      // Visit dependencies first
      const deps = workflow.edges
        .filter(e => {
          const targets = Array.isArray(e.to) ? e.to : [e.to];
          return targets.includes(nodeId);
        })
        .map(e => e.from);
      
      for (const dep of deps) {
        visit(dep);
      }
      
      visited.add(nodeId);
      order.push(nodeId);
    };
    
    for (const node of workflow.nodes) {
      visit(node.id);
    }
    
    return order;
  }

  /**
   * Escape special characters for Mermaid
   */
  private escapeMermaid(text: string): string {
    return text
      .replace(/\[/g, '(')
      .replace(/\]/g, ')')
      .replace(/"/g, '&quot;');
  }
}

/**
 * Create workflow visualizer instance
 */
export function createWorkflowVisualizer(): WorkflowVisualizer {
  return new WorkflowVisualizer();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/workflow/workflow-visualizer.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/workflow/workflow-visualizer.ts tests/unit/workflow/workflow-visualizer.test.ts
git commit -m "feat(workflow): add workflow visualizer

- Generate text-based workflow diagrams
- Generate Mermaid flowcharts
- Support parallel branches and conditions
- Handle workflow loops"
```

---

## Phase 4: Tool Implementation

### Task 7: List Workflows Tool

**Files:**
- Create: `src/tools/implementations/list-workflows.tool.ts`
- Test: `tests/unit/tools/list-workflows.tool.test.ts`

**Purpose:** Tool to list all available workflow definitions.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/tools/list-workflows.tool.test.ts
import { describe, it, expect, vi } from 'vitest';
import { ListWorkflowsTool } from '../../src/tools/implementations/list-workflows.tool';

describe('ListWorkflowsTool', () => {
  it('should list available workflows', async () => {
    const mockWorkflows = [
      { id: 'wf-1', name: 'Workflow 1', description: 'First workflow' },
      { id: 'wf-2', name: 'Workflow 2' }
    ];
    
    const mockLoader = {
      loadAll: vi.fn().mockReturnValue(mockWorkflows)
    };
    
    const tool = new ListWorkflowsTool(mockLoader as any, {} as any);
    const result = await tool.execute({}, {});
    
    expect(result).toContain('Workflow 1');
    expect(result).toContain('Workflow 2');
    expect(result).toContain('First workflow');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/tools/list-workflows.tool.test.ts`

Expected: FAIL

- [ ] **Step 3: Implement ListWorkflowsTool**

```typescript
// src/tools/implementations/list-workflows.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { Logger } from '../../logger';

export class ListWorkflowsTool extends BaseTool {
  name = 'list_workflows';
  description = '列出所有可用的工作流定义';
  parameters = z.object({});

  constructor(
    private workflowLoader: WorkflowLoader,
    private logger: Logger
  ) {
    super();
  }

  async execute(_args: any, context: ToolContext): Promise<string> {
    this.logger.debug('Tool list_workflows called');

    try {
      const workflows = this.workflowLoader.loadAll();

      if (workflows.length === 0) {
        return '没有可用的工作流定义';
      }

      let output = `共有 ${workflows.length} 个可用工作流：\n\n`;
      
      for (const workflow of workflows) {
        output += `**${workflow.name}** (${workflow.id})\n`;
        if (workflow.description) {
          output += `  ${workflow.description}\n`;
        }
        output += `  版本: ${workflow.version} | 节点数: ${workflow.nodes.length}\n\n`;
      }

      output += '使用 "运行工作流 <id>" 来执行工作流';
      
      return output;
    } catch (error) {
      this.logger.error('list_workflows failed', { error: (error as Error).message });
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/tools/list-workflows.tool.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/implementations/list-workflows.tool.ts tests/unit/tools/list-workflows.tool.test.ts
git commit -m "feat(tools): add list_workflows tool

- List all available workflow definitions
- Display workflow metadata (name, version, node count)"
```

---

### Task 8: Run Workflow Tool

**Files:**
- Create: `src/tools/implementations/run-workflow.tool.ts`
- Test: `tests/unit/tools/run-workflow.tool.test.ts`

**Purpose:** Tool to start or resume workflow execution.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/tools/run-workflow.tool.test.ts
import { describe, it, expect, vi } from 'vitest';
import { RunWorkflowTool } from '../../src/tools/implementations/run-workflow.tool';

describe('RunWorkflowTool', () => {
  it('should start new workflow', async () => {
    const mockWorkflow = {
      id: 'test-wf',
      name: 'Test Workflow',
      version: '1.0',
      nodes: [{ id: 'node-1', agent: 'default', action: 'execute' }],
      edges: []
    };
    
    const mockLoader = {
      load: vi.fn().mockReturnValue(mockWorkflow)
    };
    
    const mockEngine = {
      initializeState: vi.fn().mockReturnValue({
        workflow_id: 'test-wf',
        instance_id: 'instance-123',
        status: 'pending'
      })
    };
    
    const tool = new RunWorkflowTool(
      mockLoader as any,
      mockEngine as any,
      {} as any,
      {} as any,
      {} as any
    );
    
    const result = await tool.execute({ workflow_id: 'test-wf' }, {});
    
    expect(result).toContain('工作流已启动');
    expect(result).toContain('instance-123');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tests && npm run test:unit -- tests/unit/tools/run-workflow.tool.test.ts`

Expected: FAIL

- [ ] **Step 3: Implement RunWorkflowTool**

```typescript
// src/tools/implementations/run-workflow.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { WorkflowEngine } from '../../workflow/workflow-engine';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';
import { randomUUID } from 'crypto';

export class RunWorkflowTool extends BaseTool {
  name = 'run_workflow';
  description = '启动或恢复工作流执行';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
    instance_id: z.string().optional().describe('现有实例ID（恢复时使用）'),
    context: z.record(z.any()).optional().describe('初始上下文变量')
  });

  constructor(
    private workflowLoader: WorkflowLoader,
    private workflowEngine: WorkflowEngine,
    private agentOrchestrator: AgentOrchestrator,
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const sessionId = this.getSessionId(context);
    this.logger.info('Tool run_workflow called', { 
      sessionId,
      workflowId: args.workflow_id,
      instanceId: args.instance_id 
    });

    try {
      // Load workflow definition
      const workflow = this.workflowLoader.load(args.workflow_id);
      if (!workflow) {
        return `错误: 找不到工作流 "${args.workflow_id}"`;
      }

      let state;

      if (args.instance_id) {
        // Resume existing workflow
        state = await this.workflowPersistence.load(args.instance_id);
        if (!state) {
          return `错误: 找不到工作流实例 "${args.instance_id}"`;
        }
        
        state.status = 'running';
        await this.workflowPersistence.save(state);
        
        this.logger.info('Workflow resumed', { instanceId: args.instance_id });
        return `工作流已恢复\n实例 ID: ${args.instance_id}\n工作流: ${workflow.name}\n当前状态: ${state.status}`;
      } else {
        // Start new workflow
        const instanceId = randomUUID();
        state = this.workflowEngine.initializeState(workflow, instanceId);
        state.context = args.context || {};
        state.status = 'running';
        
        await this.workflowPersistence.save(state);
        
        // Start execution (in real implementation, this would run asynchronously)
        // For now, just initialize
        this.logger.info('Workflow started', { instanceId, workflowId: workflow.id });
        
        return `工作流已启动\n实例 ID: ${instanceId}\n工作流: ${workflow.name}\n初始节点: ${workflow.nodes[0]?.name || workflow.nodes[0]?.id}`;
      }
    } catch (error) {
      this.logger.error('run_workflow failed', { error: (error as Error).message });
      return `启动失败: ${(error as Error).message}`;
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tests && npm run test:unit -- tests/unit/tools/run-workflow.tool.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/implementations/run-workflow.tool.ts tests/unit/tools/run-workflow.tool.test.ts
git commit -m "feat(tools): add run_workflow tool

- Start new workflow execution
- Resume existing workflow instance
- Save state to persistence layer"
```

---

### Task 9: Remaining Tools

**Files:**
- Create: `src/tools/implementations/pause-workflow.tool.ts`
- Create: `src/tools/implementations/resume-workflow.tool.ts`
- Create: `src/tools/implementations/get-workflow-status.tool.ts`
- Create: `src/tools/implementations/visualize-workflow.tool.ts`
- Create: `src/tools/implementations/interrupt-agent.tool.ts`
- Create: `src/tools/implementations/resume-agent.tool.ts`

**Purpose:** Complete the workflow tool suite.

- [ ] **Step 1: Implement remaining tools**

```typescript
// src/tools/implementations/pause-workflow.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class PauseWorkflowTool extends BaseTool {
  name = 'pause_workflow';
  description = '暂停工作流执行';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID')
  });

  constructor(
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const state = await this.workflowPersistence.load(args.instance_id);
      if (!state) {
        return `错误: 找不到工作流实例 "${args.instance_id}"`;
      }

      state.status = 'paused';
      await this.workflowPersistence.save(state);
      
      return `工作流已暂停\n实例 ID: ${args.instance_id}`;
    } catch (error) {
      return `暂停失败: ${(error as Error).message}`;
    }
  }
}
```

```typescript
// src/tools/implementations/resume-workflow.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class ResumeWorkflowTool extends BaseTool {
  name = 'resume_workflow';
  description = '恢复暂停的工作流';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID'),
    from_node: z.string().optional().describe('从指定节点恢复')
  });

  constructor(
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const state = await this.workflowPersistence.load(args.instance_id);
      if (!state) {
        return `错误: 找不到工作流实例 "${args.instance_id}"`;
      }

      state.status = 'running';
      if (args.from_node) {
        state.current_node = args.from_node;
      }
      
      await this.workflowPersistence.save(state);
      
      return `工作流已恢复\n实例 ID: ${args.instance_id}`;
    } catch (error) {
      return `恢复失败: ${(error as Error).message}`;
    }
  }
}
```

```typescript
// src/tools/implementations/get-workflow-status.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class GetWorkflowStatusTool extends BaseTool {
  name = 'get_workflow_status';
  description = '获取工作流状态和进度';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID')
  });

  constructor(
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const state = await this.workflowPersistence.load(args.instance_id);
      if (!state) {
        return `错误: 找不到工作流实例 "${args.instance_id}"`;
      }

      let output = `工作流状态\n============\n`;
      output += `实例 ID: ${state.instance_id}\n`;
      output += `工作流: ${state.workflow_id}\n`;
      output += `状态: ${state.status}\n`;
      output += `当前节点: ${state.current_node || 'N/A'}\n`;
      output += `开始时间: ${new Date(state.started_at).toLocaleString()}\n`;
      
      if (state.completed_at) {
        output += `完成时间: ${new Date(state.completed_at).toLocaleString()}\n`;
      }
      
      output += `\n节点状态:\n`;
      for (const [nodeId, nodeState] of state.node_states) {
        output += `  - ${nodeId}: ${nodeState.status}\n`;
      }
      
      return output;
    } catch (error) {
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
```

```typescript
// src/tools/implementations/visualize-workflow.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { WorkflowVisualizer } from '../../workflow/workflow-visualizer';
import type { Logger } from '../../logger';

export class VisualizeWorkflowTool extends BaseTool {
  name = 'visualize_workflow';
  description = '生成工作流可视化图表';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
    format: z.enum(['text', 'mermaid']).default('text').describe('输出格式')
  });

  constructor(
    private workflowLoader: WorkflowLoader,
    private workflowVisualizer: WorkflowVisualizer,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const workflow = this.workflowLoader.load(args.workflow_id);
      if (!workflow) {
        return `错误: 找不到工作流 "${args.workflow_id}"`;
      }

      if (args.format === 'mermaid') {
        return this.workflowVisualizer.toMermaid(workflow);
      } else {
        return this.workflowVisualizer.toText(workflow);
      }
    } catch (error) {
      return `可视化失败: ${(error as Error).message}`;
    }
  }
}
```

```typescript
// src/tools/implementations/interrupt-agent.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { Logger } from '../../logger';

export class InterruptAgentTool extends BaseTool {
  name = 'interrupt_agent';
  description = '中断当前 Agent 执行';
  parameters = z.object({
    session_id: z.string().describe('Agent 会话 ID'),
    save_context: z.boolean().default(true).describe('是否保存上下文')
  });

  constructor(
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      await this.agentOrchestrator.interruptAgent(args.session_id);
      return `Agent 已中断\n会话 ID: ${args.session_id}\n上下文已保存`;
    } catch (error) {
      return `中断失败: ${(error as Error).message}`;
    }
  }
}
```

```typescript
// src/tools/implementations/resume-agent.tool.ts
import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { Logger } from '../../logger';

export class ResumeAgentTool extends BaseTool {
  name = 'resume_agent';
  description = '恢复被中断的 Agent';
  parameters = z.object({
    session_id: z.string().describe('Agent 会话 ID')
  });

  constructor(
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      await this.agentOrchestrator.resumeAgent(args.session_id);
      return `Agent 已恢复\n会话 ID: ${args.session_id}`;
    } catch (error) {
      return `恢复失败: ${(error as Error).message}`;
    }
  }
}
```

- [ ] **Step 2: Create simple tests for remaining tools**

```typescript
// tests/unit/tools/workflow-tools.test.ts
import { describe, it, expect } from 'vitest';
import { PauseWorkflowTool } from '../../src/tools/implementations/pause-workflow.tool';
import { ResumeWorkflowTool } from '../../src/tools/implementations/resume-workflow.tool';

describe('Workflow Tools', () => {
  it('should pause workflow', async () => {
    const mockPersistence = {
      load: () => Promise.resolve({ instance_id: 'test', status: 'running' }),
      save: () => Promise.resolve()
    };
    
    const tool = new PauseWorkflowTool(mockPersistence as any, {} as any);
    const result = await tool.execute({ instance_id: 'test' }, {});
    
    expect(result).toContain('已暂停');
  });

  it('should resume workflow', async () => {
    const mockPersistence = {
      load: () => Promise.resolve({ instance_id: 'test', status: 'paused' }),
      save: () => Promise.resolve()
    };
    
    const tool = new ResumeWorkflowTool(mockPersistence as any, {} as any);
    const result = await tool.execute({ instance_id: 'test' }, {});
    
    expect(result).toContain('已恢复');
  });
});
```

- [ ] **Step 3: Run all tests**

Run: `cd tests && npm run test:unit -- tests/unit/tools/`

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/tools/implementations/pause-workflow.tool.ts \
        src/tools/implementations/resume-workflow.tool.ts \
        src/tools/implementations/get-workflow-status.tool.ts \
        src/tools/implementations/visualize-workflow.tool.ts \
        src/tools/implementations/interrupt-agent.tool.ts \
        src/tools/implementations/resume-agent.tool.ts \
        tests/unit/tools/workflow-tools.test.ts
git commit -m "feat(tools): add workflow orchestration tools

- pause_workflow: pause workflow execution
- resume_workflow: resume paused workflow
- get_workflow_status: view workflow progress
- visualize_workflow: generate workflow diagrams
- interrupt_agent: interrupt agent execution
- resume_agent: resume interrupted agent"
```

---

## Phase 5: Integration & Integration Tests

### Task 10: Update Main Plugin

**Files:**
- Modify: `src/workflow/index.ts` (create index file)
- Modify: `index.ts` (integrate workflow layer)

**Purpose:** Wire everything together and integrate with main plugin.

- [ ] **Step 1: Create workflow index file**

```typescript
// src/workflow/index.ts
/**
 * Workflow Layer - Public API
 */

// Types
export type {
  WorkflowDefinition,
  WorkflowNode,
  WorkflowEdge,
  WorkflowLoop,
  WorkflowConfig,
  WorkflowState,
  NodeState,
  ExecutionLogEntry
} from './types';

// Classes
export { WorkflowEngine } from './workflow-engine';
export { WorkflowLoader } from './workflow-loader';
export { WorkflowPersistence } from './workflow-persistence';
export { WorkflowVisualizer } from './workflow-visualizer';
export { AgentOrchestrator, AgentState } from './agent-orchestrator';

// Factory functions
export { createWorkflowLoader } from './workflow-loader';
export { createWorkflowPersistence } from './workflow-persistence';
export { createWorkflowVisualizer } from './workflow-visualizer';
export { createAgentOrchestrator } from './agent-orchestrator';
```

- [ ] **Step 2: Update main plugin index.ts**

Add workflow initialization and tool registration to the main plugin file.

- [ ] **Step 3: Commit**

```bash
git add src/workflow/index.ts
git commit -m "feat(workflow): add workflow layer public API

- Export all workflow types and classes
- Provide factory functions for instantiation"
```

---

### Task 11: Integration Tests

**Files:**
- Create: `tests/integration/workflow-integration.test.ts`

**Purpose:** End-to-end integration testing of the workflow system.

- [ ] **Step 1: Write integration test**

```typescript
// tests/integration/workflow-integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WorkflowEngine } from '../../src/workflow/workflow-engine';
import { WorkflowLoader } from '../../src/workflow/workflow-loader';
import { WorkflowPersistence } from '../../src/workflow/workflow-persistence';
import { AgentOrchestrator } from '../../src/workflow/agent-orchestrator';
import { WorkflowVisualizer } from '../../src/workflow/workflow-visualizer';
import type { WorkflowDefinition } from '../../src/workflow/types';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

describe('Workflow Integration', () => {
  const testDir = '/tmp/test-workflow-integration';
  const workflowsDir = join(testDir, 'workflows');
  const stateDir = join(testDir, 'state');
  
  const mockLogger: any = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };

  const mockClient: any = {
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
    // Create workflow definition
    const workflow: WorkflowDefinition = {
      id: 'test-integration',
      name: 'Integration Test Workflow',
      version: '1.0',
      nodes: [
        { id: 'start', agent: 'default', action: 'start' },
        { id: 'process', agent: 'frontend-dev', action: 'process' },
        { id: 'end', agent: 'default', action: 'complete' }
      ],
      edges: [
        { from: 'start', to: 'process' },
        { from: 'process', to: 'end' }
      ]
    };

    // Save workflow file
    writeFileSync(
      join(workflowsDir, 'test-integration.json'),
      JSON.stringify(workflow, null, 2)
    );

    // Initialize components
    const loader = new WorkflowLoader(mockLogger, workflowsDir);
    const engine = new WorkflowEngine(mockLogger);
    const persistence = new WorkflowPersistence(mockLogger, stateDir);
    const orchestrator = new AgentOrchestrator(mockClient, mockLogger);
    const visualizer = new WorkflowVisualizer();

    // Load and validate
    const loaded = loader.load('test-integration');
    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe('test-integration');

    // Test topological sort
    const order = engine.getExecutionOrder(loaded!);
    expect(order).toEqual(['start', 'process', 'end']);

    // Initialize state
    const state = engine.initializeState(loaded!, 'test-instance-1');
    expect(state.workflow_id).toBe('test-integration');
    expect(state.status).toBe('pending');

    // Save state
    await persistence.save(state);
    const loadedState = await persistence.load('test-instance-1');
    expect(loadedState).not.toBeNull();
    expect(loadedState?.workflow_id).toBe('test-integration');

    // Test visualization
    const textViz = visualizer.toText(loaded!);
    expect(textViz).toContain('Integration Test Workflow');
    expect(textViz).toContain('[start]');

    const mermaidViz = visualizer.toMermaid(loaded!);
    expect(mermaidViz).toContain('graph TD');
    expect(mermaidViz).toContain('start --> process');

    // Test agent orchestration
    const sessionId = await orchestrator.spawnAgent(workflow.nodes[1], { test: true });
    expect(sessionId).toBe('session-1');

    const agentState = orchestrator.getAgentState(sessionId);
    expect(agentState?.node_id).toBe('process');
    expect(agentState?.agent_id).toBe('frontend-dev');

    // Interrupt and resume
    await orchestrator.interruptAgent(sessionId);
    let state2 = orchestrator.getAgentState(sessionId);
    expect(state2?.status).toBe('interrupted');

    await orchestrator.resumeAgent(sessionId);
    state2 = orchestrator.getAgentState(sessionId);
    expect(state2?.status).toBe('running');
  });
});
```

- [ ] **Step 2: Run integration test**

Run: `cd tests && npm run test:integration`

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add tests/integration/workflow-integration.test.ts
git commit -m "test(workflow): add workflow integration tests

- Test complete workflow lifecycle
- Validate all components work together
- Include persistence and agent orchestration"
```

---

## Phase 6: Regression Testing

### Task 12: Update Regression Tests

**Files:**
- Modify: `tests/unit/regression.test.ts` (add workflow checks)

**Purpose:** Ensure workflow system doesn't break existing functionality.

- [ ] **Step 1: Add workflow regression checks**

Add to existing regression.test.ts:

```typescript
// Add to regression.test.ts

describe('Workflow Regression Tests', () => {
  const srcDir = join(__dirname, '../../src');

  it('should have all workflow files', () => {
    const requiredFiles = [
      'workflow/index.ts',
      'workflow/types.ts',
      'workflow/workflow-engine.ts',
      'workflow/workflow-loader.ts',
      'workflow/workflow-persistence.ts',
      'workflow/workflow-visualizer.ts',
      'workflow/agent-orchestrator.ts'
    ];

    for (const file of requiredFiles) {
      expect(existsSync(join(srcDir, file))).toBe(true);
    }
  });

  it('should have all workflow tools', () => {
    const requiredTools = [
      'tools/implementations/list-workflows.tool.ts',
      'tools/implementations/run-workflow.tool.ts',
      'tools/implementations/pause-workflow.tool.ts',
      'tools/implementations/resume-workflow.tool.ts',
      'tools/implementations/get-workflow-status.tool.ts',
      'tools/implementations/visualize-workflow.tool.ts',
      'tools/implementations/interrupt-agent.tool.ts',
      'tools/implementations/resume-agent.tool.ts'
    ];

    for (const file of requiredTools) {
      expect(existsSync(join(srcDir, file))).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run regression tests**

Run: `cd tests && npm run test:unit -- tests/unit/regression.test.ts`

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add tests/unit/regression.test.ts
git commit -m "test(regression): add workflow regression tests

- Verify all workflow files exist
- Check all workflow tools are present
- Ensure backward compatibility"
```

---

## Phase 7: Functional Testing with OpenCode

### Task 13: Create Test Workflow Config

**Files:**
- Create: `.opencode/workflows/website-dev.json`

**Purpose:** Example workflow for functional testing.

- [ ] **Step 1: Create example workflow**

```json
{
  "id": "website-dev",
  "name": "企业网站开发工作流",
  "description": "完整的企业网站开发流程，包括架构设计、并行开发、代码审查和测试",
  "version": "1.0.0",
  "nodes": [
    {
      "id": "architect",
      "agent": "default",
      "action": "analyze",
      "name": "架构设计",
      "description": "分析需求并设计系统架构",
      "timeout": 300
    },
    {
      "id": "frontend",
      "agent": "frontend-dev",
      "action": "implement",
      "name": "前端开发",
      "description": "实现前端页面和交互",
      "parallel": true,
      "timeout": 600
    },
    {
      "id": "backend",
      "agent": "backend-dev",
      "action": "implement",
      "name": "后端开发",
      "description": "实现后端 API 和服务",
      "parallel": true,
      "timeout": 600
    },
    {
      "id": "review",
      "agent": "code-reviewer",
      "action": "review",
      "name": "代码审查",
      "description": "审查前后端代码质量",
      "timeout": 300
    },
    {
      "id": "test",
      "agent": "test-expert",
      "action": "test",
      "name": "测试验收",
      "description": "执行全面测试",
      "timeout": 300
    }
  ],
  "edges": [
    { "from": "architect", "to": ["frontend", "backend"] },
    { "from": "frontend", "to": "review" },
    { "from": "backend", "to": "review" },
    { "from": "review", "to": "test" }
  ],
  "loops": [
    {
      "node_id": "test",
      "condition": "output.passed !== true",
      "target": "frontend",
      "max_iterations": 3,
      "cooldown": 60
    }
  ],
  "config": {
    "default_timeout": 300,
    "max_parallel": 4,
    "persistence_enabled": true,
    "auto_resume": true,
    "on_error": "stop"
  }
}
```

- [ ] **Step 2: Test with OpenCode**

Run functional tests:
```bash
# List workflows
opencode run "列出所有工作流"

# Visualize workflow
opencode run "可视化工作流 website-dev"

# Run workflow
opencode run "运行工作流 website-dev"

# Check status
opencode run "获取工作流状态"
```

- [ ] **Step 3: Commit**

```bash
git add .opencode/workflows/website-dev.json
git commit -m "feat(config): add example website development workflow

- 5-node DAG with parallel execution
- Frontend and backend parallel development
- Code review and testing phases
- Feedback loop for test failures"
```

---

## Final Verification

### Task 14: Final Regression Test

- [ ] **Step 1: Run all tests**

```bash
cd tests
npm run test:unit
npm run test:integration
npm run test:e2e
```

Expected: All tests pass

- [ ] **Step 2: TypeScript compilation**

```bash
cd /home/wuching/project/test/.opencode/plugins/agent-role-manager
npx tsc --noEmit
```

Expected: No errors

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "feat: complete workflow system implementation

- DAG execution engine with topological sort
- Declarative workflow configuration (JSON)
- Cross-session state persistence
- Text and Mermaid visualization
- Agent orchestration with interrupt/resume
- 8 new workflow tools
- Comprehensive test suite (unit, integration, e2e)
- Example workflow for website development

All tests passing ✓"
```

---

## Summary

**Implementation Complete!**

This plan implements:
1. ✅ DAG execution with topological sorting
2. ✅ Declarative JSON workflow definitions
3. ✅ File-based cross-session persistence
4. ✅ Text and Mermaid visualization
5. ✅ Agent interruption and resumption
6. ✅ Feedback loops for iterative development
7. ✅ Full test coverage (unit, integration, e2e)
8. ✅ OpenCode functional testing

**Next Steps**: Execute this plan using subagent-driven-development or inline execution.
