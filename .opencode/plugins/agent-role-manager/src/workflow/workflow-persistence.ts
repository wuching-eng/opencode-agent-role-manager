import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import { WorkflowState } from '../types';
import { Logger } from '../logger';

export class WorkflowPersistence {
  constructor(private logger: Logger, private stateDir: string) {
    this.ensureDirectoriesSync();
  }

  private ensureDirectoriesSync(): void {
    if (!fsSync.existsSync(this.stateDir)) {
      fsSync.mkdirSync(this.stateDir, { recursive: true });
    }
    const archiveDir = path.join(this.stateDir, 'archive');
    if (!fsSync.existsSync(archiveDir)) {
      fsSync.mkdirSync(archiveDir, { recursive: true });
    }
  }

  private getStateFilePath(instanceId: string): string {
    return path.join(this.stateDir, `${instanceId}.json`);
  }

  private getArchiveFilePath(instanceId: string): string {
    return path.join(this.stateDir, 'archive', `${instanceId}.json`);
  }

  async save(state: WorkflowState): Promise<void> {
    const filePath = this.getStateFilePath(state.instanceId);
    const json = JSON.stringify(state, null, 2);
    await fs.writeFile(filePath, json, 'utf-8');
    this.logger.debug('Workflow state saved', { instanceId: state.instanceId });
  }

  async load(instanceId: string): Promise<WorkflowState | null> {
    // Try to load from main directory first
    const filePath = this.getStateFilePath(instanceId);
    
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const state = JSON.parse(content) as WorkflowState;
      this.logger.debug('Workflow state loaded', { instanceId });
      return state;
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
      // File not found in main directory, try archive
    }
    
    // Try to load from archive directory
    const archivePath = this.getArchiveFilePath(instanceId);
    
    try {
      const content = await fs.readFile(archivePath, 'utf-8');
      const state = JSON.parse(content) as WorkflowState;
      this.logger.debug('Workflow state loaded from archive', { instanceId });
      return state;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        this.logger.debug('Workflow state not found', { instanceId });
        return null;
      }
      throw error;
    }
  }

  async listActive(): Promise<WorkflowState[]> {
    try {
      const files = await fs.readdir(this.stateDir);
      const states: WorkflowState[] = [];
      
      for (const file of files) {
        if (!file.endsWith('.json') || file === 'archive') continue;
        
        const instanceId = file.replace('.json', '');
        const state = await this.load(instanceId);
        
        if (state && state.status !== 'completed' && state.status !== 'failed') {
          states.push(state);
        }
      }
      
      this.logger.debug('Listed active workflows', { count: states.length });
      return states;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  async archive(instanceId: string): Promise<void> {
    const sourcePath = this.getStateFilePath(instanceId);
    const archivePath = this.getArchiveFilePath(instanceId);
    
    await fs.rename(sourcePath, archivePath);
    this.logger.debug('Workflow archived', { instanceId });
  }

  /**
   * 检查工作流是否可以恢复
   */
  async canResume(instanceId: string): Promise<{ canResume: boolean; state?: WorkflowState; reason?: string }> {
    const state = await this.load(instanceId);
    if (!state) {
      return { canResume: false, reason: 'State file not found' };
    }
    
    if (state.status === 'completed') {
      return { canResume: false, reason: 'Workflow already completed', state };
    }
    
    if (state.status === 'failed') {
      return { canResume: true, state }; // 允许从失败状态重试
    }
    
    const hasPendingNodes = state.nodeStatuses.some(ns => ns.status === 'pending' || ns.status === 'failed');
    if (!hasPendingNodes) {
      return { canResume: false, reason: 'No pending or failed nodes to resume', state };
    }
    
    return { canResume: true, state };
  }
}

export function createWorkflowPersistence(logger: Logger, stateDir: string): WorkflowPersistence {
  return new WorkflowPersistence(logger, stateDir);
}