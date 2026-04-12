/**
 * 工作流加载器
 * 从文件系统加载和验证工作流定义
 */

import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '../logger';
import { WorkflowDefinition, WorkflowNode } from '../types';

export class WorkflowLoader {
  constructor(private logger: Logger, private workflowsDir: string) {}

  loadAll(): WorkflowDefinition[] {
    const workflows: WorkflowDefinition[] = [];
    
    if (!fs.existsSync(this.workflowsDir)) {
      this.logger.warn('Workflows directory not found', { dir: this.workflowsDir });
      return workflows;
    }

    const files = fs.readdirSync(this.workflowsDir);
    
    for (const file of files) {
      const filePath = path.join(this.workflowsDir, file);
      const stat = fs.statSync(filePath);
      
      if (stat.isFile() && (file.endsWith('.json') || file.endsWith('.yaml') || file.endsWith('.yml'))) {
        try {
          const workflow = this.loadFromFile(filePath);
          workflows.push(workflow);
        } catch (error) {
          this.logger.warn('Failed to load workflow file', { file, error });
        }
      }
    }

    this.logger.info('Loaded workflows', { count: workflows.length });
    return workflows;
  }

  load(id: string): WorkflowDefinition | null {
    const extensions = ['.json', '.yaml', '.yml'];
    
    for (const ext of extensions) {
      const filePath = path.join(this.workflowsDir, `${id}${ext}`);
      
      if (fs.existsSync(filePath)) {
        try {
          return this.loadFromFile(filePath);
        } catch (error) {
          this.logger.warn('Failed to load workflow', { id, error });
          return null;
        }
      }
    }

    this.logger.debug('Workflow not found', { id });
    return null;
  }

  loadFromFile(filePath: string): WorkflowDefinition {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    const ext = path.extname(filePath);
    
    if (ext === '.yaml' || ext === '.yml') {
      this.logger.debug('YAML file requested, throwing error', { filePath });
      throw new Error('YAML parsing not supported. Please use JSON format.');
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    
    let workflow: any;
    try {
      workflow = JSON.parse(content);
    } catch (error) {
      throw new Error(`Failed to parse JSON: ${filePath}`);
    }

    this.validate(workflow);
    return workflow as WorkflowDefinition;
  }

  validate(workflow: any): void {
    if (!workflow.id) {
      throw new Error('Workflow must have an id');
    }
    
    if (!workflow.name) {
      throw new Error('Workflow must have a name');
    }
    
    if (!workflow.version) {
      throw new Error('Workflow must have a version');
    }
    
    if (!workflow.nodes || !Array.isArray(workflow.nodes)) {
      throw new Error('Workflow must have a nodes array');
    }

    const nodeIds = new Set<string>();
    
    for (const node of workflow.nodes) {
      if (!node.id) {
        throw new Error('Node must have an id');
      }
      
      if (nodeIds.has(node.id)) {
        throw new Error(`Duplicate node id: ${node.id}`);
      }
      nodeIds.add(node.id);
      
      if (!node.agent) {
        throw new Error(`Node "${node.id}" must have an agent`);
      }
      
      if (!node.action) {
        throw new Error(`Node "${node.id}" must have an action`);
      }
    }

    if (workflow.edges && Array.isArray(workflow.edges)) {
      for (const edge of workflow.edges) {
        if (!edge.from || !edge.to) {
          throw new Error('Edge must have "from" and "to" fields');
        }
        
        if (!nodeIds.has(edge.from)) {
          throw new Error(`Edge references non-existent node: ${edge.from}`);
        }
        
        // Handle both single target and array of targets
        const targets = Array.isArray(edge.to) ? edge.to : [edge.to];
        for (const target of targets) {
          if (!nodeIds.has(target)) {
            throw new Error(`Edge references non-existent node: ${target}`);
          }
        }
      }
    }

    this.logger.debug('Workflow validated', { id: workflow.id });
  }
}

export function createWorkflowLoader(logger: Logger, workflowsDir: string): WorkflowLoader {
  return new WorkflowLoader(logger, workflowsDir);
}
