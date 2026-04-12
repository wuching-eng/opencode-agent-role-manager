/**
 * WorkflowExecutor Unit Tests
 * 工作流执行引擎测试
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { WorkflowExecutor } from '../../../src/workflow/workflow-executor';
import { WorkflowEngine } from '../../../src/workflow/workflow-engine';
import { WorkflowPersistence } from '../../../src/workflow/workflow-persistence';
import { AgentOrchestrator } from '../../../src/workflow/agent-orchestrator';
import { WorkflowLoader } from '../../../src/workflow/workflow-loader';
import { Logger } from '../../../src/logger';
import { WorkflowDefinition, WorkflowState, WorkflowNode } from '../../../src/types';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as fsSync from 'fs';

// Mock modules
vi.mock('../../../src/logger', () => ({
  Logger: vi.fn().mockImplementation((module: string) => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    module
  }))
}));

describe('WorkflowExecutor', () => {
  let logger: Logger;
  let engine: WorkflowEngine;
  let executor: WorkflowExecutor;
  let tempDir: string;
  let persistence: WorkflowPersistence;
  let mockOrchestrator: AgentOrchestrator;
  let mockLoader: WorkflowLoader;

  beforeEach(async () => {
    // Create temp directory for tests
    tempDir = path.join(os.tmpdir(), `workflow-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });
    
    // Create logger
    logger = new Logger('test');
    
    // Create engine
    engine = new WorkflowEngine(logger);
    
    // Create persistence
    persistence = new WorkflowPersistence(logger, tempDir);
    
    // Create mock orchestrator
    mockOrchestrator = {
      spawnAgent: vi.fn().mockResolvedValue('session-123'),
      getAgentState: vi.fn().mockReturnValue({
        status: 'completed',
        started_at: Date.now(),
        completed_at: Date.now()
      }),
      interruptAgent: vi.fn(),
      resumeAgent: vi.fn(),
      terminateAgent: vi.fn()
    } as any;
    
    // Create mock loader
    mockLoader = {
      load: vi.fn(),
      loadAll: vi.fn(),
      loadFromFile: vi.fn()
    } as any;
    
    // Create executor with mocked dependencies
    executor = new WorkflowExecutor(
      engine,
      persistence,
      mockOrchestrator,
      mockLoader,
      logger
    );
  });

  afterEach(async () => {
    // Cleanup temp directory
    try {
      await fs.rmdir(tempDir, { recursive: true });
    } catch {}
    vi.clearAllMocks();
  });

  describe('executeWorkflow', () => {
    it('should execute simple workflow with single node', async () => {
      const workflow: WorkflowDefinition = {
        id: 'test-workflow',
        name: 'Test Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'frontend-dev',
            action: 'create-file'
          }
        ]
      };

      await executor.executeWorkflow(workflow, 'test-instance-1');

      expect(logger.info).toHaveBeenCalledWith(
        'Starting workflow execution',
        expect.objectContaining({ workflowId: 'test-workflow', instanceId: 'test-instance-1' })
      );
      
      expect(mockOrchestrator.spawnAgent).toHaveBeenCalled();
    });

    it('should execute workflow with dependencies in order', async () => {
      const executionOrder: string[] = [];
      
      mockOrchestrator.spawnAgent = vi.fn().mockImplementation((node: any) => {
        executionOrder.push(node.id);
        return Promise.resolve(`session-${node.id}`);
      });

      const workflow: WorkflowDefinition = {
        id: 'dependent-workflow',
        name: 'Dependent Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'frontend-dev',
            action: 'step1'
          },
          { 
            id: 'node2', 
            agent: 'backend-dev',
            action: 'step2',
            dependencies: ['node1']
          }
        ]
      };

      await executor.executeWorkflow(workflow, 'test-instance-2');

      expect(executionOrder).toEqual(['node1', 'node2']);
      expect(logger.info).toHaveBeenCalledWith(
        'Workflow completed',
        expect.objectContaining({ instanceId: 'test-instance-2' })
      );
    });

    it('should execute parallel nodes simultaneously', async () => {
      const spawnCalls: string[] = [];
      
      mockOrchestrator.spawnAgent = vi.fn().mockImplementation((node: any) => {
        spawnCalls.push(node.id);
        return Promise.resolve(`session-${node.id}`);
      });

      const workflow: WorkflowDefinition = {
        id: 'parallel-workflow',
        name: 'Parallel Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'action1'
          },
          { 
            id: 'node2', 
            agent: 'agent2',
            action: 'action2'
          },
          { 
            id: 'node3', 
            agent: 'agent3',
            action: 'action3',
            dependencies: ['node1', 'node2']
          }
        ]
      };

      await executor.executeWorkflow(workflow, 'test-instance-3');

      // First two should be spawned
      expect(spawnCalls).toContain('node1');
      expect(spawnCalls).toContain('node2');
      expect(spawnCalls).toContain('node3');
    });

    it('should handle node execution failure gracefully', async () => {
      mockOrchestrator.spawnAgent = vi.fn().mockRejectedValue(new Error('Execution failed'));

      const workflow: WorkflowDefinition = {
        id: 'failing-workflow',
        name: 'Failing Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'action1'
          }
        ]
      };

      await expect(
        executor.executeWorkflow(workflow, 'test-instance-4')
      ).rejects.toThrow('Execution failed');

      expect(logger.error).toHaveBeenCalled();
    });

    it('should prevent duplicate workflow execution', async () => {
      const workflow: WorkflowDefinition = {
        id: 'duplicate-workflow',
        name: 'Duplicate Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'action1'
          }
        ]
      };

      // Start first execution
      const execPromise1 = executor.executeWorkflow(workflow, 'test-instance-5');
      
      // Small delay to ensure execution started
      await new Promise(resolve => setTimeout(resolve, 50));
      
      // Try to start second execution immediately
      const execPromise2 = executor.executeWorkflow(workflow, 'test-instance-5');

      await Promise.allSettled([execPromise1, execPromise2]);

      // Should log warning about duplicate
      expect(logger.warn).toHaveBeenCalledWith(
        'Workflow already running',
        expect.objectContaining({ instanceId: 'test-instance-5' })
      );
    });

    it('should save state after each node completion', async () => {
      const workflow: WorkflowDefinition = {
        id: 'state-test-workflow',
        name: 'State Test Workflow',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' }
        ]
      };

      await executor.executeWorkflow(workflow, 'test-state-1');

      // Load state to verify it was saved
      const state = await persistence.load('test-state-1');
      expect(state).toBeDefined();
      expect(state?.status).toBe('completed');
      expect(state?.nodeStatuses[0].status).toBe('completed');
    });
  });

  describe('waitForAgentCompletion', () => {
    it('should wait for agent to complete', async () => {
      let callCount = 0;
      mockOrchestrator.getAgentState = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount < 3) {
          return { status: 'running', started_at: Date.now() };
        }
        return { status: 'completed', started_at: Date.now(), completed_at: Date.now() };
      });

      await (executor as any).waitForAgentCompletion('session-123', { aborted: false } as AbortSignal);

      expect(mockOrchestrator.getAgentState).toHaveBeenCalledTimes(3);
    });

    it('should throw on agent failure', async () => {
      mockOrchestrator.getAgentState = vi.fn().mockReturnValue({
        status: 'failed',
        error: 'Agent crashed',
        started_at: Date.now()
      });

      await expect(
        (executor as any).waitForAgentCompletion('session-123', { aborted: false } as AbortSignal)
      ).rejects.toThrow('Agent execution failed: Agent crashed');
    });

    it('should throw on timeout', async () => {
      mockOrchestrator.getAgentState = vi.fn().mockReturnValue({
        status: 'running',
        started_at: Date.now() - 31 * 60 * 1000 // 31 minutes ago
      });

      await expect(
        (executor as any).waitForAgentCompletion('session-123', { aborted: false } as AbortSignal)
      ).rejects.toThrow('Agent execution timeout');
    });

    it('should throw on abort signal', async () => {
      const abortController = new AbortController();
      abortController.abort();

      await expect(
        (executor as any).waitForAgentCompletion('session-123', abortController.signal)
      ).rejects.toThrow('Workflow execution aborted');
    });
  });

  describe('buildTaskDescription', () => {
    it('should build description for frontend-dev agent', () => {
      const node: WorkflowNode = {
        id: 'create-page',
        agent: 'frontend-dev',
        action: 'create-html'
      };

      const context = {
        workflowName: 'Website Builder',
        instanceId: 'inst-123'
      };

      const description = (executor as any).buildTaskDescription(node, context);

      expect(description).toContain('执行任务: create-page');
      expect(description).toContain('Agent角色: frontend-dev');
      expect(description).toContain('请创建前端代码文件');
      expect(description).toContain('创建响应式HTML页面');
    });

    it('should build description for backend-dev agent', () => {
      const node: WorkflowNode = {
        id: 'create-api',
        agent: 'backend-dev',
        action: 'create-endpoint'
      };

      const context = {
        workflowName: 'API Builder',
        instanceId: 'inst-456'
      };

      const description = (executor as any).buildTaskDescription(node, context);

      expect(description).toContain('执行任务: create-api');
      expect(description).toContain('Agent角色: backend-dev');
      expect(description).toContain('请创建后端API代码');
    });

    it('should include context information', () => {
      const node: WorkflowNode = {
        id: 'process-data',
        agent: 'default',
        action: 'process'
      };

      const context = {
        workflowName: 'Data Processor',
        instanceId: 'inst-789',
        context: { key: 'value', number: 42 }
      };

      const description = (executor as any).buildTaskDescription(node, context);

      expect(description).toContain('上下文信息');
      expect(description).toContain('key');
      expect(description).toContain('value');
    });

    it('should include node name if available', () => {
      const node = {
        id: 'my-node',
        agent: 'default',
        action: 'action',
        name: 'My Custom Node'
      };

      const context = {
        workflowName: 'Test',
        instanceId: 'inst-1'
      };

      const description = (executor as any).buildTaskDescription(node, context);

      expect(description).toContain('任务名称: My Custom Node');
    });
  });

  describe('stopWorkflow', () => {
    it('should stop running workflow', async () => {
      const workflow: WorkflowDefinition = {
        id: 'stoppable-workflow',
        name: 'Stoppable Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'long-running'
          }
        ]
      };

      // Make spawnAgent never resolve to simulate long-running
      mockOrchestrator.spawnAgent = vi.fn().mockImplementation(() => {
        return new Promise(() => {}); // Never resolves
      });

      // Start workflow execution
      const execPromise = executor.executeWorkflow(workflow, 'test-stop-1');
      
      // Small delay to ensure execution started
      await new Promise(resolve => setTimeout(resolve, 50));
      
      // Stop it
      await executor.stopWorkflow('test-stop-1');

      // Wait for the execution to complete (it should abort)
      await expect(execPromise).rejects.toThrow();

      expect(logger.info).toHaveBeenCalledWith(
        'Workflow stopped',
        expect.objectContaining({ instanceId: 'test-stop-1' })
      );
    });

    it('should handle stop for non-running workflow', async () => {
      await executor.stopWorkflow('non-existent-instance');
      
      // Should not throw
      const stopCalls = (logger.info as any).mock?.calls?.filter(
        (call: any[]) => call[0] === 'Workflow stopped'
      );
      expect(stopCalls).toHaveLength(0);
    });
  });

  describe('isRunning', () => {
    it('should return true for running workflow', async () => {
      const workflow: WorkflowDefinition = {
        id: 'check-workflow',
        name: 'Check Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'action1'
          }
        ]
      };

      // Make it run slowly
      mockOrchestrator.spawnAgent = vi.fn().mockImplementation(() => {
        return new Promise(resolve => setTimeout(resolve, 500));
      });

      executor.executeWorkflow(workflow, 'check-instance');
      
      // Small delay to ensure execution started
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(executor.isRunning('check-instance')).toBe(true);
    });

    it('should return false for non-running workflow', () => {
      expect(executor.isRunning('not-running')).toBe(false);
    });
  });

  describe('workflow state persistence', () => {
    it('should persist completed state', async () => {
      const workflow: WorkflowDefinition = {
        id: 'persist-test',
        name: 'Persist Test',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' }
        ]
      };

      await executor.executeWorkflow(workflow, 'persist-instance');

      const state = await persistence.load('persist-instance');
      expect(state).toBeDefined();
      expect(state?.workflowId).toBe('persist-test');
      expect(state?.status).toBe('completed');
      expect(state?.nodeStatuses).toHaveLength(1);
      expect(state?.nodeStatuses[0].status).toBe('completed');
    });

    it('should handle context passing', async () => {
      const context = { key: 'value', nested: { prop: 123 } };
      
      const workflow: WorkflowDefinition = {
        id: 'context-test',
        name: 'Context Test',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' }
        ]
      };

      await executor.executeWorkflow(workflow, 'context-instance', context);

      const state = await persistence.load('context-instance');
      expect(state?.context).toEqual(context);
    });
  });
});
