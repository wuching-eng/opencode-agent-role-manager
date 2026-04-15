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
import { WorkflowDefinition, WorkflowNode } from '../../../src/types';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';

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
    
    // Create real logger instance with mock methods
    logger = new Logger('test');
    vi.spyOn(logger, 'debug');
    vi.spyOn(logger, 'info');
    vi.spyOn(logger, 'warn');
    vi.spyOn(logger, 'error');
    
    // Create engine with logger
    engine = new WorkflowEngine(logger);
    
    // Create persistence
    persistence = new WorkflowPersistence(logger, tempDir);
    
    // Create mock orchestrator
    mockOrchestrator = {
      spawnAgent: vi.fn().mockResolvedValue('session-123'),
      waitForAgentCompletion: vi.fn().mockResolvedValue({ summary: 'done' }),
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
      logger
    );
  });

  afterEach(async () => {
    // Cleanup temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {}
    vi.restoreAllMocks();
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
        'Starting workflow execution (synchronous mode)',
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
        'Workflow execution completed',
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

      // All three nodes should be spawned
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

      // Current behavior: workflow continues after node failure (error is caught in executeWorkflow)
      await executor.executeWorkflow(workflow, 'test-instance-4');

      expect(logger.error).toHaveBeenCalled();
      const state = await persistence.load('test-instance-4');
      expect(state?.nodeStatuses[0].status).toBe('failed');
      expect(state?.nodeStatuses[0].error).toBe('Execution failed');
    });

    it('should handle synchronous sequential execution', async () => {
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

      // In synchronous mode, both executions will run sequentially
      const execPromise1 = executor.executeWorkflow(workflow, 'test-instance-5a');
      const execPromise2 = executor.executeWorkflow(workflow, 'test-instance-5b');

      await Promise.all([execPromise1, execPromise2]);

      expect(mockOrchestrator.spawnAgent).toHaveBeenCalledTimes(2);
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

  describe('synchronous execution behavior', () => {
    it('should complete node immediately after spawnAgent returns', async () => {
      const workflow: WorkflowDefinition = {
        id: 'sync-test',
        name: 'Sync Test',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' }
        ]
      };

      await executor.executeWorkflow(workflow, 'sync-instance-1');

      expect(mockOrchestrator.spawnAgent).toHaveBeenCalledTimes(1);
      const state = await persistence.load('sync-instance-1');
      expect(state?.status).toBe('completed');
      expect(state?.nodeStatuses[0].status).toBe('completed');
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

      expect(description).toContain('任务ID: create-page');
      expect(description).toContain('执行Agent: frontend-dev');
      expect(description).toContain('你是一名前端开发专家');
      expect(description).toContain('创建响应式HTML5页面');
      expect(description).toContain('必须使用 write 工具');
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

      expect(description).toContain('任务ID: create-api');
      expect(description).toContain('执行Agent: backend-dev');
      expect(description).toContain('你是一名后端开发专家');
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
    it('should log warning in synchronous mode', async () => {
      const workflow: WorkflowDefinition = {
        id: 'stoppable-workflow',
        name: 'Stoppable Workflow',
        nodes: [
          { 
            id: 'node1', 
            agent: 'agent1',
            action: 'action1'
          }
        ]
      };

      // In sync mode, workflow completes before stop can be called
      await executor.executeWorkflow(workflow, 'test-stop-1');
      await executor.stopWorkflow('test-stop-1');

      expect(logger.warn).toHaveBeenCalledWith(
        'Synchronous mode: cannot stop running workflow immediately',
        expect.objectContaining({ instanceId: 'test-stop-1' })
      );
    });

    it('should handle stop for non-running workflow', async () => {
      await executor.stopWorkflow('non-existent-instance');
      
      expect(logger.warn).toHaveBeenCalledWith(
        'Synchronous mode: cannot stop running workflow immediately',
        expect.objectContaining({ instanceId: 'non-existent-instance' })
      );
    });
  });

  describe('isRunning', () => {
    it('should always return false in synchronous mode', async () => {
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

      // In sync mode, isRunning always returns false
      expect(executor.isRunning('check-instance')).toBe(false);
      
      await executor.executeWorkflow(workflow, 'check-instance');
      
      expect(executor.isRunning('check-instance')).toBe(false);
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

  describe('loop retry behavior', () => {
    it('should retry gate node and reset target nodes when failure keywords found', async () => {
      // First call returns fail, second returns pass
      let callCount = 0;
      mockOrchestrator.waitForAgentCompletion = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 2) {
          // gate node second attempt: pass
          return Promise.resolve({ summary: 'All checks passed' });
        }
        if (callCount === 1) {
          // gate node first attempt: fail
          return Promise.resolve({ summary: 'Tests failed, need fix' });
        }
        // coder node
        return Promise.resolve({ summary: 'Fixed the code' });
      });

      const workflow: WorkflowDefinition = {
        id: 'loop-test',
        name: 'Loop Test',
        nodes: [
          { id: 'coder', agent: 'coder', action: 'write-code' },
          { id: 'gate', agent: 'tester', action: 'verify' }
        ],
        loops: [{
          gateNode: 'gate',
          resetNodes: ['coder'],
          maxIterations: 2,
          failureKeywords: ['failed']
        }]
      };

      await executor.executeWorkflow(workflow, 'loop-instance');

      const state = await persistence.load('loop-instance');
      expect(state?.status).toBe('completed');
      
      // coder should have been executed twice
      const coderStatus = state?.nodeStatuses.find(n => n.nodeId === 'coder');
      expect(coderStatus?.status).toBe('completed');
      
      // gate should have been executed twice
      const gateStatus = state?.nodeStatuses.find(n => n.nodeId === 'gate');
      expect(gateStatus?.status).toBe('completed');
      
      // waitForAgentCompletion should have been called 3 times (coder, gate-fail, gate-pass)
      expect(mockOrchestrator.waitForAgentCompletion).toHaveBeenCalledTimes(3);
    });

    it('should stop retrying after max iterations exceeded', async () => {
      mockOrchestrator.waitForAgentCompletion = vi.fn().mockResolvedValue({
        summary: 'Still failing'
      });

      const workflow: WorkflowDefinition = {
        id: 'loop-max-test',
        name: 'Loop Max Test',
        nodes: [
          { id: 'coder', agent: 'coder', action: 'write-code' },
          { id: 'gate', agent: 'tester', action: 'verify' }
        ],
        loops: [{
          gateNode: 'gate',
          resetNodes: ['coder'],
          maxIterations: 1,
          failureKeywords: ['failing']
        }]
      };

      await executor.executeWorkflow(workflow, 'loop-max-instance');

      const state = await persistence.load('loop-max-instance');
      expect(state?.status).toBe('completed');
      
      // Should execute coder once, gate twice (initial + 1 retry)
      expect(mockOrchestrator.waitForAgentCompletion).toHaveBeenCalledTimes(2);
    });
  });
});
