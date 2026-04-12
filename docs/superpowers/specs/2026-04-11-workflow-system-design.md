# Workflow System Design
## Agent Role Manager Plugin - DAG-based Orchestration

**Date**: 2026-04-11
**Status**: Draft

---

## 1. Overview

Implement a declarative workflow system with DAG (Directed Acyclic Graph) execution engine for the Agent Role Manager plugin. This enables dynamic agent orchestration with support for:
- Declarative workflow definition (JSON/YAML)
- Parallel execution with dependency resolution
- Cross-session state persistence
- Workflow visualization (text + Mermaid)
- Agent interruption and resumption
- Feedback loops for iterative development

---

## 2. Architecture

### 2.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Workflow Layer (New)                      │
├──────────────┬──────────────┬──────────────┬───────────────┤
│   Workflow   │   Workflow   │   Workflow   │   Workflow    │
│   Engine     │   Loader     │Persistence   │  Visualizer   │
│  (DAG exec)  │(config parse)│ (file-based) │ (text/graph)  │
└──────┬───────┴──────┬───────┴──────┬───────┴───────┬──────┘
       │              │              │               │
       └──────────────┴──────────────┴───────────────┘
                          │
┌─────────────────────────┼─────────────────────────────────┐
│      Orchestrator       │      (Agent Lifecycle Mgmt)      │
│  ┌──────────────────────┼──────────────────────────────┐   │
│  │   Agent Controller   │   (Interrupt/Resume/State)   │   │
│  └──────────────────────┼──────────────────────────────┘   │
└─────────────────────────┼─────────────────────────────────┘
                          │
┌─────────────────────────┼─────────────────────────────────┐
│      Core Layer         │      (Extended)                  │
│  ┌──────────────────────┼──────────────────────────────┐   │
│  │   EventBus          │  ← workflow:* events added     │   │
│  │   SessionManager    │  ← interruption support        │   │
│  └──────────────────────┴──────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘
```

### 2.2 Layer Responsibilities

#### Workflow Layer
- **WorkflowEngine**: DAG execution, dependency resolution, parallel scheduling
- **WorkflowLoader**: Parse and validate workflow definitions
- **WorkflowPersistence**: Save/load workflow state across sessions
- **WorkflowVisualizer**: Generate text/Mermaid diagrams
- **AgentOrchestrator**: Manage agent lifecycle, interruptions, state transitions

#### Orchestrator Layer
- **AgentController**: Handle agent interrupts, pauses, resumes
- **StateManager**: Track workflow execution state per agent
- **FeedbackLoop**: Manage iterative cycles (test → fix → retest)

#### Core Layer (Extended)
- **EventBus**: New workflow events (`workflow:started`, `workflow:completed`, `node:executed`)
- **SessionManager**: Support agent interruption and state preservation

---

## 3. Data Models

### 3.1 Workflow Definition

```typescript
interface WorkflowDefinition {
  id: string;
  name: string;
  description?: string;
  version: string;
  
  // DAG Nodes (agents/tasks)
  nodes: WorkflowNode[];
  
  // DAG Edges (dependencies)
  edges: WorkflowEdge[];
  
  // Feedback loops for iteration
  loops?: WorkflowLoop[];
  
  // Global configuration
  config?: WorkflowConfig;
}

interface WorkflowNode {
  id: string;
  agent: string;              // Agent role ID
  action: string;             // Action type: "execute", "review", "test"
  name?: string;
  description?: string;
  
  // Task configuration
  task?: {
    type?: string;            // Template type from agent config
    description?: string;     // Custom task description
    params?: Record<string, any>;  // Template variables
  };
  
  // Execution configuration
  timeout?: number;           // Timeout in seconds (default: 300)
  retries?: number;           // Retry count on failure (default: 0)
  parallel?: boolean;         // Allow parallel execution with siblings
  
  // Interruption configuration
  interruptible?: boolean;    // Can be interrupted (default: true)
  
  // Output handling
  output?: {
    save_to?: string;         // Save output to context variable
    condition?: string;       // Condition for proceeding (e.g., "success", "approved")
  };
}

interface WorkflowEdge {
  from: string;
  to: string | string[];      // Single or multiple targets
  condition?: string;         // Condition for traversing (e.g., "output.status === 'success'")
}

interface WorkflowLoop {
  node_id: string;            // Node that triggers loop
  condition: string;          // Loop condition (e.g., "output.result === 'failed'")
  target: string;             // Target node to return to
  max_iterations: number;     // Max retry count
  cooldown?: number;          // Seconds to wait before retry
}

interface WorkflowConfig {
  default_timeout: number;
  max_parallel: number;
  persistence_enabled: boolean;
  auto_resume: boolean;       // Auto-resume interrupted workflows
  on_error: 'stop' | 'continue' | 'retry';
}
```

### 3.2 Workflow State

```typescript
interface WorkflowState {
  workflow_id: string;
  instance_id: string;        // Unique per execution
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  
  // Execution tracking
  started_at: number;
  completed_at?: number;
  current_node?: string;
  
  // Node states
  node_states: Map<string, NodeState>;
  
  // Context variables (shared across nodes)
  context: Record<string, any>;
  
  // Loop tracking
  loop_counters: Map<string, number>;  // node_id -> iteration count
  
  // History
  execution_log: ExecutionLogEntry[];
}

interface NodeState {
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

interface ExecutionLogEntry {
  timestamp: number;
  node_id: string;
  event: 'started' | 'completed' | 'failed' | 'interrupted' | 'resumed';
  details?: any;
}
```

---

## 4. Key Features

### 4.1 DAG Execution Engine

**Topological Sort**: Determine execution order respecting dependencies
**Parallel Execution**: Run independent nodes concurrently
**Dependency Resolution**: Wait for all prerequisites before starting a node

```typescript
class WorkflowEngine {
  async execute(workflow: WorkflowDefinition): Promise<WorkflowState>;
  async executeNode(nodeId: string, state: WorkflowState): Promise<void>;
  async executeParallel(nodes: string[], state: WorkflowState): Promise<void>;
  getExecutionOrder(workflow: WorkflowDefinition): string[];  // Topological sort
}
```

### 4.2 Agent Orchestration

**Agent Lifecycle Management**:
```typescript
class AgentOrchestrator {
  async spawnAgent(node: WorkflowNode, context: any): Promise<string>;  // Returns session ID
  async interruptAgent(sessionId: string): Promise<void>;  // Pause execution
  async resumeAgent(sessionId: string): Promise<void>;     // Resume from interruption
  async terminateAgent(sessionId: string): Promise<void>;  // Force stop
  async getAgentState(sessionId: string): Promise<AgentState>;
}
```

**Interruption Mechanism**:
- Store full context (workflow state, node state, agent output) on interrupt
- Allow user to switch to different agent or modify workflow
- Resume from exact interruption point

### 4.3 Cross-Session Persistence

**Storage Strategy**:
```
.opencode/
├── workflows/
│   ├── website-dev.json          # Workflow definitions
│   └── api-design.yaml
└── workflow-state/               # State persistence
    ├── website-dev-uuid-1.json   # Instance 1 state
    └── api-design-uuid-2.json
```

**Persistence API**:
```typescript
class WorkflowPersistence {
  async save(state: WorkflowState): Promise<void>;
  async load(instanceId: string): Promise<WorkflowState | null>;
  async listActive(): Promise<WorkflowState[]>;
  async archive(instanceId: string): Promise<void>;
}
```

### 4.4 Visualization

**Text Format** (for terminal):
```
Website Development Workflow
============================

[architect]        ┐
  analyze          │
                   │
  ├─→ [frontend]   │ Parallel
  │   implement    │ Execution
  │                │
  └─→ [backend]    ┘
      implement
           │
           ▼
      [review]
       review
           │
           ▼
       [test]
        test
    ┌────┴────┐
    │         │
 success   failed
    │         │
    ▼         ▼
   done    → [frontend]
            (loop max: 3)
```

**Mermaid Format** (for documentation):
```mermaid
graph TD
    A[architect<br/>analyze] --> B[frontend<br/>implement]
    A --> C[backend<br/>implement]
    B --> D[review<br/>review]
    C --> D
    D --> E[test<br/>test]
    E -->|success| F[done]
    E -->|failed| B
    style E fill:#f9f,stroke:#333
    style F fill:#9f9,stroke:#333
```

### 4.5 Feedback Loops

**Loop Definition**:
```json
{
  "loops": [{
    "node_id": "test",
    "condition": "output.result === 'failed'",
    "target": "frontend",
    "max_iterations": 3,
    "cooldown": 60
  }]
}
```

**Loop Execution**:
1. Test node executes
2. Check condition: if passed → continue, if failed → loop
3. Increment loop counter
4. If max_iterations reached → mark as failed
5. Otherwise, wait for cooldown and restart from target node

---

## 5. API Design

### 5.1 New Tools

```typescript
// Workflow management
interface ListWorkflowsTool {
  name: 'list_workflows';
  description: 'List all available workflow definitions';
}

interface RunWorkflowTool {
  name: 'run_workflow';
  description: 'Start or resume a workflow execution';
  parameters: {
    workflow_id: string;
    instance_id?: string;      // Resume existing
    context?: Record<string, any>;
  };
}

interface PauseWorkflowTool {
  name: 'pause_workflow';
  description: 'Pause/interrupt a running workflow';
  parameters: {
    instance_id: string;
  };
}

interface ResumeWorkflowTool {
  name: 'resume_workflow';
  description: 'Resume a paused workflow';
  parameters: {
    instance_id: string;
    from_node?: string;        // Resume from specific node
  };
}

interface GetWorkflowStatusTool {
  name: 'get_workflow_status';
  description: 'Get current status and progress';
  parameters: {
    instance_id: string;
  };
}

interface VisualizeWorkflowTool {
  name: 'visualize_workflow';
  description: 'Generate workflow visualization';
  parameters: {
    workflow_id: string;
    format: 'text' | 'mermaid';
  };
}

// Agent orchestration
interface InterruptAgentTool {
  name: 'interrupt_agent';
  description: 'Interrupt current agent execution';
  parameters: {
    session_id: string;
    save_context?: boolean;
  };
}

interface ResumeAgentTool {
  name: 'resume_agent';
  description: 'Resume interrupted agent';
  parameters: {
    session_id: string;
  };
}
```

### 5.2 Commands

```bash
# List available workflows
opencode run "列出所有工作流"

# Run a workflow
opencode run "运行工作流 website-dev，任务：开发企业网站"

# Check status
opencode run "查看工作流状态 instance-xxx"

# Visualize
opencode run "可视化工作流 website-dev"

# Pause/Resume
opencode run "暂停工作流 instance-xxx"
opencode run "恢复工作流 instance-xxx"

# Agent interrupt during workflow
opencode run "中断当前 agent，切换到 code-reviewer 审查代码"
```

---

## 6. Integration with OpenCode

### 6.1 Agent Definition Enhancement

Update agents.json to include workflow-specific configuration:

```json
{
  "agents": {
    "frontend-dev": {
      "name": "前端开发专家",
      "workflow_config": {
        "interruptible": true,
        "timeout": 600,
        "checkpoint_on": ["file_saved", "test_passed"]
      }
    }
  }
}
```

### 6.2 Event Integration

New workflow events published to EventBus:
- `workflow:started` - Workflow execution begins
- `workflow:completed` - Workflow finished successfully
- `workflow:failed` - Workflow failed
- `workflow:interrupted` - Workflow was interrupted
- `node:started` - Node execution begins
- `node:completed` - Node finished
- `node:failed` - Node failed
- `agent:interrupted` - Agent was interrupted
- `agent:resumed` - Agent resumed

---

## 7. File Structure

```
.opencode/plugins/agent-role-manager/
├── src/
│   ├── workflow/                    # NEW: Workflow layer
│   │   ├── index.ts
│   │   ├── workflow-engine.ts       # DAG execution
│   │   ├── workflow-loader.ts       # Config loading
│   │   ├── workflow-persistence.ts  # State persistence
│   │   ├── workflow-visualizer.ts   # Visualization
│   │   ├── agent-orchestrator.ts    # Agent lifecycle
│   │   └── types.ts                 # Workflow types
│   │
│   ├── tools/                       # EXTENDED
│   │   └── implementations/
│   │       ├── run-workflow.tool.ts
│   │       ├── pause-workflow.tool.ts
│   │       ├── resume-workflow.tool.ts
│   │       ├── list-workflows.tool.ts
│   │       ├── get-workflow-status.tool.ts
│   │       ├── visualize-workflow.tool.ts
│   │       ├── interrupt-agent.tool.ts
│   │       └── resume-agent.tool.ts
│   │
│   └── core/
│       └── event-bus.ts            # EXTENDED: add workflow events
│
└── tests/
    └── unit/
        └── workflow/               # NEW: Workflow tests
            ├── workflow-engine.test.ts
            ├── workflow-loader.test.ts
            ├── workflow-persistence.test.ts
            ├── workflow-visualizer.test.ts
            └── agent-orchestrator.test.ts
```

---

## 8. Error Handling

### 8.1 Node Failure Strategies

```typescript
type ErrorStrategy = 'stop' | 'continue' | 'retry' | 'fallback';

interface NodeErrorConfig {
  strategy: ErrorStrategy;
  fallback_node?: string;     // For 'fallback' strategy
  retry_delay?: number;       // Seconds between retries
  max_retries?: number;
  on_error?: string;          // Hook: execute this node on error
}
```

### 8.2 Recovery Mechanisms

- **Checkpointing**: Save state before each node execution
- **Retry with backoff**: Exponential backoff for transient failures
- **Dead letter queue**: Failed nodes can be queued for manual review

---

## 9. Testing Strategy

### 9.1 Unit Tests

- **WorkflowEngine**: Topological sort, parallel execution, error handling
- **WorkflowLoader**: Config validation, schema checking
- **WorkflowPersistence**: Save/load, state recovery
- **WorkflowVisualizer**: Text/Mermaid generation accuracy
- **AgentOrchestrator**: Interruption/resumption, state management

### 9.2 Integration Tests

- Full workflow execution end-to-end
- Cross-session persistence verification
- Agent interruption and resume flow
- Feedback loop iteration testing

### 9.3 Regression Tests

- Import path validation
- DAG cycle detection
- Config schema validation
- Backward compatibility with existing agents

---

## 10. Migration Path

### Phase 1: Core Infrastructure
- Implement WorkflowEngine and DAG execution
- Add persistence layer
- Basic visualization

### Phase 2: Orchestration
- AgentOrchestrator with interrupt/resume
- Integration with SessionManager
- Event system extension

### Phase 3: Tools and UX
- New workflow tools
- CLI commands
- Visualization enhancements

### Phase 4: Polish
- Feedback loops
- Advanced error handling
- Performance optimization

---

## 11. Open Questions

1. **Loop conditions**: Should we support complex JavaScript expressions or simplified DSL?
2. **Visualization**: Do we need interactive web-based visualization or static diagrams?
3. **Multi-workflow**: Should we support running multiple workflows simultaneously?
4. **Versioning**: How to handle workflow definition versioning and migration?

---

## 12. Appendix

### A. Example Workflow Configs

**Simple Linear**:
```json
{
  "id": "simple-task",
  "name": "简单任务",
  "nodes": [
    { "id": "step1", "agent": "default", "action": "execute" },
    { "id": "step2", "agent": "code-reviewer", "action": "review" }
  ],
  "edges": [{ "from": "step1", "to": "step2" }]
}
```

**Parallel Development**:
```json
{
  "id": "parallel-dev",
  "nodes": [
    { "id": "architect", "agent": "default", "action": "design" },
    { "id": "frontend", "agent": "frontend-dev", "action": "implement", "parallel": true },
    { "id": "backend", "agent": "backend-dev", "action": "implement", "parallel": true },
    { "id": "integrate", "agent": "default", "action": "integrate" }
  ],
  "edges": [
    { "from": "architect", "to": ["frontend", "backend"] },
    { "from": "frontend", "to": "integrate" },
    { "from": "backend", "to": "integrate" }
  ]
}
```

**With Feedback Loop**:
```json
{
  "id": "iterative-dev",
  "nodes": [
    { "id": "dev", "agent": "frontend-dev", "action": "implement" },
    { "id": "test", "agent": "test-expert", "action": "test" }
  ],
  "edges": [
    { "from": "dev", "to": "test" },
    { "from": "test", "to": "dev", "condition": "output.passed !== true" }
  ],
  "loops": [{
    "node_id": "test",
    "condition": "output.passed !== true",
    "target": "dev",
    "max_iterations": 3
  }]
}
```

---

*End of Design Document*
