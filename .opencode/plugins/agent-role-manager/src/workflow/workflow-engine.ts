/**
 * 工作流引擎
 * DAG (有向无环图) 执行引擎
 * 使用 Kahn 算法进行拓扑排序
 */

import { Logger } from '../logger';
import { 
  WorkflowDefinition, 
  WorkflowState, 
  WorkflowNode, 
  NodeStatus,
  NodeStatusType,
  WorkflowStatus 
} from '../types';

export class WorkflowEngine {
  constructor(private logger: Logger) {}

  /**
   * Kahn's algorithm for topological sort
   * 计算工作流的执行顺序（拓扑排序）
   */
  getExecutionOrder(workflow: WorkflowDefinition): string[] {
    this.logger.debug('Computing execution order for workflow', { nodeCount: workflow.nodes.length });

    if (!workflow.nodes || workflow.nodes.length === 0) {
      return [];
    }

    // Build adjacency list and calculate in-degrees
    const nodeIds = new Set(workflow.nodes.map(n => n.id));
    const inDegrees = new Map<string, number>();
    const adjacencyList = new Map<string, string[]>();

    // Initialize
    workflow.nodes.forEach(node => {
      inDegrees.set(node.id, 0);
      adjacencyList.set(node.id, []);
    });

    // Build graph
    workflow.nodes.forEach(node => {
      if (node.dependencies) {
        node.dependencies.forEach(dep => {
          // Check if dependency exists in workflow
          if (!nodeIds.has(dep)) {
            this.logger.error(`Dependency not found: ${dep} for node ${node.id}`);
            throw new Error(`Dependency not found: ${dep}`);
          }
          
          // Add edge: dep -> node.id
          const edges = adjacencyList.get(dep) || [];
          edges.push(node.id);
          adjacencyList.set(dep, edges);
          
          // Increment in-degree
          inDegrees.set(node.id, (inDegrees.get(node.id) || 0) + 1);
        });
      }
    });

    // Kahn's algorithm: Process nodes with 0 in-degree
    const queue: string[] = [];
    const result: string[] = [];

    // Find all nodes with in-degree 0
    inDegrees.forEach((degree, nodeId) => {
      if (degree === 0) {
        queue.push(nodeId);
      }
    });

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      result.push(currentId);

      // Process neighbors
      const neighbors = adjacencyList.get(currentId) || [];
      neighbors.forEach(neighborId => {
        const newDegree = (inDegrees.get(neighborId) || 0) - 1;
        inDegrees.set(neighborId, newDegree);
        
        if (newDegree === 0) {
          queue.push(neighborId);
        }
      });
    }

    // Check for cycles
    if (result.length !== workflow.nodes.length) {
      // Find nodes not in result (part of cycle)
      const cycleNodes = workflow.nodes
        .map(n => n.id)
        .filter(id => !result.includes(id));
      
      this.logger.error('Cycle detected in workflow', { cycleNodes });
      throw new Error(`Cycle detected in workflow. Cannot resolve dependencies for nodes: ${cycleNodes.join(', ')}`);
    }

    this.logger.debug('Execution order computed', { order: result });
    return result;
  }

  /**
   * Get nodes that can execute in parallel
   * 识别可以并行执行的节点组
   */
  getParallelGroups(workflow: WorkflowDefinition): string[][] {
    this.logger.debug('Computing parallel groups for workflow', { nodeCount: workflow.nodes.length });

    if (!workflow.nodes || workflow.nodes.length === 0) {
      return [];
    }

    const executionOrder = this.getExecutionOrder(workflow);
    const nodeMap = new Map(workflow.nodes.map(n => [n.id, n]));
    
    // Track at which "level" each node executes
    const nodeLevels = new Map<string, number>();
    
    executionOrder.forEach(nodeId => {
      const node = nodeMap.get(nodeId)!;
      let level = 0;
      
      if (node.dependencies && node.dependencies.length > 0) {
        // Node level is max(level of dependencies) + 1
        level = Math.max(...node.dependencies.map(dep => nodeLevels.get(dep) || 0)) + 1;
      }
      
      nodeLevels.set(nodeId, level);
    });

    // Group nodes by level
    const groups = new Map<number, string[]>();
    nodeLevels.forEach((level, nodeId) => {
      const group = groups.get(level) || [];
      group.push(nodeId);
      groups.set(level, group);
    });

    // Convert to array of arrays, sorted by level
    const result: string[][] = [];
    const sortedLevels = Array.from(groups.keys()).sort((a, b) => a - b);
    
    sortedLevels.forEach(level => {
      result.push(groups.get(level)!);
    });

    this.logger.debug('Parallel groups computed', { groups: result });
    return result;
  }

  /**
   * Initialize workflow state
   * 初始化工作流状态
   */
  initializeState(workflow: WorkflowDefinition, instanceId: string): WorkflowState {
    this.logger.debug('Initializing workflow state', { instanceId, nodeCount: workflow.nodes.length });

    this.logger.debug('Workflow object frozen check', { 
      isFrozen: Object.isFrozen(workflow),
      isExtensible: Object.isExtensible(workflow),
      hasLoops: !!workflow.loops,
      loopsType: workflow.loops ? typeof workflow.loops : 'undefined'
    });

    const nodeStatuses: NodeStatus[] = workflow.nodes.map(node => ({
      nodeId: node.id,
      status: 'pending' as NodeStatusType,
      output: null,
      error: null,
      startedAt: null,
      completedAt: null
    }));

    const state: WorkflowState = {
      instanceId,
      workflowId: workflow.id,
      status: 'pending' as WorkflowStatus,
      nodes: workflow.nodes,
      nodeStatuses,
      context: {}
    };

    this.logger.info('Workflow state initialized', { instanceId, nodeCount: workflow.nodes.length });
    return state;
  }

  /**
   * Check if node dependencies are satisfied
   * 检查节点依赖是否已满足
   */
  canExecute(nodeId: string, workflow: WorkflowDefinition, state: WorkflowState): boolean {
    const node = workflow.nodes.find(n => n.id === nodeId);
    
    if (!node) {
      this.logger.error(`Node not found: ${nodeId}`);
      throw new Error(`Node not found: ${nodeId}`);
    }

    const nodeStatus = state.nodeStatuses.find(ns => ns.nodeId === nodeId);
    
    if (!nodeStatus) {
      this.logger.error(`Node status not found: ${nodeId}`);
      throw new Error(`Node status not found: ${nodeId}`);
    }

    // Cannot execute if already running or completed
    if (nodeStatus.status === 'running' || nodeStatus.status === 'completed') {
      return false;
    }

    // If no dependencies, can execute
    if (!node.dependencies || node.dependencies.length === 0) {
      return true;
    }

    // Check all dependencies are completed
    const allDependenciesSatisfied = node.dependencies.every(depId => {
      const depStatus = state.nodeStatuses.find(ns => ns.nodeId === depId);
      if (!depStatus) {
        this.logger.error(`Dependency status not found: ${depId}`);
        return false;
      }
      return depStatus.status === 'completed';
    });

    return allDependenciesSatisfied;
  }

  /**
   * Get next executable nodes
   * 获取下一个可执行的节点列表
   */
  getNextNodes(workflow: WorkflowDefinition, state: WorkflowState): string[] {
    this.logger.debug('Getting next executable nodes', { 
      instanceId: state.instanceId,
      nodeCount: workflow.nodes.length 
    });

    const nextNodes: string[] = [];

    workflow.nodes.forEach(node => {
      try {
        if (this.canExecute(node.id, workflow, state)) {
          nextNodes.push(node.id);
        }
      } catch (error) {
        this.logger.warn(`Error checking if node can execute: ${node.id}`, { error });
      }
    });

    this.logger.debug('Next executable nodes', { nextNodes });
    return nextNodes;
  }
}
