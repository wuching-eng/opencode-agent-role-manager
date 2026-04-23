import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { WorkflowPersistence } from '../../src/workflow/workflow-persistence';
import { WorkflowLoader } from '../../src/workflow/workflow-loader';
import { WorkflowEngine } from '../../src/workflow/workflow-engine';
import { WorkflowState } from '../../src/types';
import { createLogger } from '../../src/logger';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('Workflow Resume Integration Test', () => {
  let persistence: WorkflowPersistence;
  let loader: WorkflowLoader;
  let engine: WorkflowEngine;
  let tempDir: string;
  let stateDir: string;
  let workflowDir: string;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `wf-resume-test-${Date.now()}`);
    stateDir = path.join(tempDir, 'state');
    workflowDir = path.join(tempDir, 'workflows');
    
    await fs.mkdir(stateDir, { recursive: true });
    await fs.mkdir(workflowDir, { recursive: true });
    
    const logger = createLogger('integration');
    persistence = new WorkflowPersistence(logger, stateDir);
    loader = new WorkflowLoader(logger, workflowDir);
    engine = new WorkflowEngine(logger);
    
    // 创建测试工作流
    const workflow = {
      id: 'test-resume',
      name: 'Test Resume',
      version: '1.0',
      nodes: [
        { id: 'step1', agent: 'default', action: 'setup' },
        { id: 'step2', agent: 'default', action: 'process' },
        { id: 'step3', agent: 'default', action: 'cleanup' }
      ]
    };
    await fs.writeFile(
      path.join(workflowDir, 'test-resume.json'),
      JSON.stringify(workflow, null, 2)
    );
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should detect interrupted workflow as resumable', async () => {
    // 创建中断状态：step1 完成，step2 运行中（被中断），step3 待执行
    const state: WorkflowState = {
      instanceId: 'resume-test-1',
      workflowId: 'test-resume',
      status: 'running',
      nodes: [
        { id: 'step1', agent: 'default', action: 'setup' },
        { id: 'step2', agent: 'default', action: 'process' },
        { id: 'step3', agent: 'default', action: 'cleanup' }
      ],
      nodeStatuses: [
        { 
          nodeId: 'step1', 
          status: 'completed', 
          output: 'Setup complete',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        },
        { 
          nodeId: 'step2', 
          status: 'running',
          output: null,
          error: null,
          startedAt: '2026-04-23T10:05:30Z',
          completedAt: null
        },
        { 
          nodeId: 'step3', 
          status: 'pending',
          output: null,
          error: null,
          startedAt: null,
          completedAt: null
        }
      ],
      context: { setup_result: 'done' },
      startedAt: '2026-04-23T10:00:00Z'
    };
    
    await persistence.save(state);
    
    const check = await persistence.canResume('resume-test-1');
    expect(check.canResume).toBe(true);
    expect(check.state).toBeDefined();
    expect(check.state!.nodeStatuses[0].status).toBe('completed');
    expect(check.state!.nodeStatuses[1].status).toBe('running');
    expect(check.state!.nodeStatuses[2].status).toBe('pending');
  });

  it('should resume workflow after fixing interrupted node', async () => {
    // 创建中断状态
    const state: WorkflowState = {
      instanceId: 'resume-test-2',
      workflowId: 'test-resume',
      status: 'running',
      nodes: [
        { id: 'step1', agent: 'default', action: 'setup' },
        { id: 'step2', agent: 'default', action: 'process' },
        { id: 'step3', agent: 'default', action: 'cleanup' }
      ],
      nodeStatuses: [
        { 
          nodeId: 'step1', 
          status: 'completed', 
          output: 'Setup complete',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        },
        { 
          nodeId: 'step2', 
          status: 'running',
          output: null,
          error: null,
          startedAt: '2026-04-23T10:05:30Z',
          completedAt: null
        },
        { 
          nodeId: 'step3', 
          status: 'pending',
          output: null,
          error: null,
          startedAt: null,
          completedAt: null
        }
      ],
      context: { setup_result: 'done' },
      startedAt: '2026-04-23T10:00:00Z'
    };
    
    await persistence.save(state);
    
    // 模拟 resume_workflow 工具的行为
    const check = await persistence.canResume('resume-test-2');
    expect(check.canResume).toBe(true);
    
    // 更新状态为恢复
    const resumeState = check.state!;
    resumeState.status = 'running';
    resumeState.resumedAt = new Date().toISOString();
    resumeState.resumeCount = (resumeState.resumeCount || 0) + 1;
    
    // 重置 running 节点为 pending
    const runningNode = resumeState.nodeStatuses.find(ns => ns.status === 'running');
    if (runningNode) {
      runningNode.status = 'pending';
      runningNode.startedAt = null;
    }
    
    await persistence.save(resumeState);
    
    // 验证更新后的状态
    const updated = await persistence.load('resume-test-2');
    expect(updated!.status).toBe('running');
    expect(updated!.resumedAt).toBeDefined();
    expect(updated!.resumeCount).toBe(1);
    expect(updated!.nodeStatuses[1].status).toBe('pending');
    
    // 加载工作流并验证执行顺序
    const workflow = loader.load('test-resume');
    expect(workflow).toBeDefined();
    
    const executionOrder = engine.getExecutionOrder(workflow!);
    expect(executionOrder).toEqual(['step1', 'step2', 'step3']);
    
    // 验证恢复后 step1 会被跳过
    const step1Status = updated!.nodeStatuses.find(ns => ns.nodeId === 'step1');
    expect(step1Status!.status).toBe('completed');
    
    console.log('✅ Resume workflow test passed');
    console.log(`   Instance: ${updated!.instanceId}`);
    console.log(`   Resumed at: ${updated!.resumedAt}`);
    console.log(`   Resume count: ${updated!.resumeCount}`);
    console.log(`   Step1 (completed): ${step1Status!.status}`);
    console.log(`   Step2 (pending): ${updated!.nodeStatuses[1].status}`);
    console.log(`   Step3 (pending): ${updated!.nodeStatuses[2].status}`);
  });

  it('should not resume completed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'completed-test',
      workflowId: 'test-resume',
      status: 'completed',
      nodes: [
        { id: 'step1', agent: 'default', action: 'setup' }
      ],
      nodeStatuses: [
        { 
          nodeId: 'step1', 
          status: 'completed', 
          output: 'Done',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        }
      ],
      startedAt: '2026-04-23T10:00:00Z',
      completedAt: '2026-04-23T10:05:00Z'
    };
    
    await persistence.save(state);
    
    const check = await persistence.canResume('completed-test');
    expect(check.canResume).toBe(false);
    expect(check.reason).toContain('already completed');
  });

  it('should resume failed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'failed-test',
      workflowId: 'test-resume',
      status: 'failed',
      nodes: [
        { id: 'step1', agent: 'default', action: 'setup' },
        { id: 'step2', agent: 'default', action: 'process' }
      ],
      nodeStatuses: [
        { 
          nodeId: 'step1', 
          status: 'completed', 
          output: 'Setup complete',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        },
        { 
          nodeId: 'step2', 
          status: 'failed',
          output: null,
          error: 'Connection timeout',
          startedAt: '2026-04-23T10:05:30Z',
          completedAt: '2026-04-23T10:10:00Z'
        }
      ],
      startedAt: '2026-04-23T10:00:00Z'
    };
    
    await persistence.save(state);
    
    const check = await persistence.canResume('failed-test');
    expect(check.canResume).toBe(true);
    expect(check.state!.status).toBe('failed');
  });
});
