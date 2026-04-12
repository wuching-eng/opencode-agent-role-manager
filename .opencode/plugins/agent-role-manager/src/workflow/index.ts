/**
 * Workflow Layer - Public API
 */

// Types (re-exported from main types module)
export type {
  WorkflowDefinition,
  WorkflowNode,
  WorkflowState,
  NodeStatus,
  NodeStatusType,
  WorkflowStatus
} from '../types';

// Import WorkflowNode for use in WorkflowConfig
import type { WorkflowNode } from '../types';

// Additional workflow-specific types
export interface WorkflowEdge {
  from: string;
  to: string;
  condition?: string;
}

export interface WorkflowLoop {
  nodes: string[];
  maxIterations?: number;
}

export interface WorkflowConfig {
  id: string;
  name: string;
  version: string;
  description?: string;
  nodes: WorkflowNode[];
  edges?: WorkflowEdge[];
  loops?: WorkflowLoop[];
}

export interface ExecutionLogEntry {
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  nodeId?: string;
  data?: any;
}

// Classes
export { WorkflowEngine } from './workflow-engine';
export { WorkflowLoader } from './workflow-loader';
export { WorkflowPersistence } from './workflow-persistence';
export { WorkflowVisualizer } from './workflow-visualizer';
export { AgentOrchestrator, type AgentState } from './agent-orchestrator';
export { WorkflowExecutor } from './workflow-executor';

// Factory functions
export { createWorkflowLoader } from './workflow-loader';
export { createWorkflowPersistence } from './workflow-persistence';
export { createWorkflowVisualizer } from './workflow-visualizer';
export { createAgentOrchestrator } from './agent-orchestrator';
export { createWorkflowExecutor } from './workflow-executor';
