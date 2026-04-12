/**
 * Workflow Visualizer
 * Generates text-based and Mermaid diagram visualizations of workflows
 */

import { WorkflowDefinition, WorkflowNode } from '../types';

export class WorkflowVisualizer {
  /**
   * Generate a text-based visualization of the workflow
   * Shows nodes with tree-like structure to indicate dependencies
   */
  toText(workflow: WorkflowDefinition): string {
    if (!workflow.nodes || workflow.nodes.length === 0) {
      return 'Workflow Visualization\n====================\n\nNo nodes';
    }

    const lines: string[] = [];
    lines.push('Workflow Visualization');
    lines.push('====================');
    lines.push('');

    const nodeMap = new Map(workflow.nodes.map(n => [n.id, n]));
    const executionOrder = this.getExecutionOrder(workflow);

    // Build reverse dependency map (who depends on this node)
    const dependents = new Map<string, string[]>();
    workflow.nodes.forEach(node => {
      if (node.dependencies) {
        node.dependencies.forEach(dep => {
          const deps = dependents.get(dep) || [];
          deps.push(node.id);
          dependents.set(dep, deps);
        });
      }
    });

    // Find root nodes (no dependencies)
    const rootNodes = workflow.nodes.filter(n => !n.dependencies || n.dependencies.length === 0);

    // Build tree representation
    const visited = new Set<string>();
    
    const renderNode = (nodeId: string, prefix: string = '', isLast: boolean = true): void => {
      if (visited.has(nodeId)) {
        lines.push(`${prefix}${isLast ? '└─ ' : '├─ '}${nodeId} (...)`);
        return;
      }

      visited.add(nodeId);
      const node = nodeMap.get(nodeId);
      if (!node) return;

      const connector = isLast ? '└─ ' : '├─ ';
      lines.push(`${prefix}${connector}${this.formatNode(node)}`);

      const deps = dependents.get(nodeId) || [];
      const childPrefix = prefix + (isLast ? '   ' : '│  ');

      deps.forEach((dep, index) => {
        renderNode(dep, childPrefix, index === deps.length - 1);
      });
    };

    // Render from root nodes
    rootNodes.forEach((node, index) => {
      renderNode(node.id, '', index === rootNodes.length - 1);
    });

    // Show execution order
    lines.push('');
    lines.push('Execution Order:');
    lines.push('----------------');
    
    // Identify parallel groups
    const parallelGroups = this.getParallelGroups(workflow);
    let hasParallel = false;
    
    executionOrder.forEach((nodeId, index) => {
      // Check if this node is in a parallel group with others
      const group = parallelGroups.find(g => g.includes(nodeId));
      const isParallel = group && group.length > 1;
      
      if (isParallel && !hasParallel) {
        hasParallel = true;
        lines.push(`${index + 1}. ${nodeId} [parallel]`);
      } else if (isParallel) {
        lines.push(`${index + 1}. ${nodeId} [parallel]`);
      } else {
        lines.push(`${index + 1}. ${nodeId}`);
      }
    });

    return lines.join('\n');
  }

  /**
   * Generate a Mermaid flowchart diagram
   * Compatible with Markdown rendering
   */
  toMermaid(workflow: WorkflowDefinition): string {
    if (!workflow.nodes || workflow.nodes.length === 0) {
      return 'graph TD';
    }

    const lines: string[] = [];
    lines.push('graph TD');

    const nodeMap = new Map(workflow.nodes.map(n => [n.id, n]));

    // Define nodes
    workflow.nodes.forEach(node => {
      const label = this.escapeMermaid(`${node.id}: ${node.agent}`);
      lines.push(`    ${node.id}["${label}"]`);
    });

    lines.push('');

    // Define edges
    workflow.nodes.forEach(node => {
      if (node.dependencies && node.dependencies.length > 0) {
        node.dependencies.forEach(dep => {
          lines.push(`    ${dep}-->${node.id}`);
        });
      }
    });

    return lines.join('\n');
  }

  /**
   * Format a node for text display
   */
  private formatNode(node: WorkflowNode): string {
    return `${node.id} (${node.agent})`;
  }

  /**
   * Get execution order using topological sort
   * Simplified version for display purposes
   */
  private getExecutionOrder(workflow: WorkflowDefinition): string[] {
    if (!workflow.nodes || workflow.nodes.length === 0) {
      return [];
    }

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
          if (!nodeIds.has(dep)) {
            throw new Error(`Dependency not found: ${dep}`);
          }
          
          const edges = adjacencyList.get(dep) || [];
          edges.push(node.id);
          adjacencyList.set(dep, edges);
          
          inDegrees.set(node.id, (inDegrees.get(node.id) || 0) + 1);
        });
      }
    });

    // Kahn's algorithm
    const queue: string[] = [];
    const result: string[] = [];

    inDegrees.forEach((degree, nodeId) => {
      if (degree === 0) {
        queue.push(nodeId);
      }
    });

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      result.push(currentId);

      const neighbors = adjacencyList.get(currentId) || [];
      neighbors.forEach(neighborId => {
        const newDegree = (inDegrees.get(neighborId) || 0) - 1;
        inDegrees.set(neighborId, newDegree);
        
        if (newDegree === 0) {
          queue.push(neighborId);
        }
      });
    }

    return result;
  }

  /**
   * Get parallel execution groups
   * Groups nodes that can execute at the same time (same level in DAG)
   */
  private getParallelGroups(workflow: WorkflowDefinition): string[][] {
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

    return result;
  }

  /**
   * Escape special characters for Mermaid syntax
   */
  private escapeMermaid(text: string): string {
    return text
      .replace(/"/g, '#quot;')
      .replace(/\[/g, '&#91;')
      .replace(/\]/g, '&#93;')
      .replace(/\(/g, '&#40;')
      .replace(/\)/g, '&#41;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}

/**
 * Factory function to create a WorkflowVisualizer instance
 */
export function createWorkflowVisualizer(): WorkflowVisualizer {
  return new WorkflowVisualizer();
}
