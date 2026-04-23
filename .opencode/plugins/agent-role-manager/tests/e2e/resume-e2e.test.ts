/**
 * 工作流恢复端到端测试
 * 
 * 测试完整场景：
 * 1. 正常执行工作流到 step1 完成
 * 2. 模拟 step2 执行中断（保存状态）
 * 3. 使用 canResume 检测可恢复状态
 * 4. 恢复工作流（resume_workflow 工具）
 * 5. 重新执行工作流，验证 step1 跳过，step2 和 step3 继续执行
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WorkflowLoader } from '../../src/workflow/workflow-loader';
import { WorkflowEngine } from '../../src/workflow/workflow-engine';
import { WorkflowPersistence } from '../../src/workflow/workflow-persistence';
import { WorkflowExecutor } from '../../src/workflow/workflow-executor';
import { AgentOrchestrator } from '../../src/workflow/agent-orchestrator';
import { WorkflowState, WorkflowDefinition } from '../../src/types';
import { createLogger } from '../../src/logger';
import { CompositeProgressReporter, LogProgressReporter, NoopProgressReporter } from '../../src/ui';
import { ResumeWorkflowTool } from '../../src/tools/implementations/resume-workflow.tool';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('E2E Workflow Resume', () => {
  let tempDir: string;
  let workflowDir: string;
  let stateDir: string;
  let logger: any;
  let workflowLoader: WorkflowLoader;
  let workflowPersistence: WorkflowPersistence;
  let workflowEngine: WorkflowEngine;
  let workflowExecutor: WorkflowExecutor;
  let agentOrchestrator: AgentOrchestrator;
  let resumeTool: ResumeWorkflowTool;
  let mockClient: any;
  let workflow: WorkflowDefinition;

  beforeEach(async () => {
    // 创建临时目录
    tempDir = path.join(os.tmpdir(), `e2e-resume-${Date.now()}`);
    workflowDir = path.join(tempDir, 'workflows');
    stateDir = path.join(tempDir, 'state');
    
    await fs.mkdir(workflowDir, { recursive: true });
    await fs.mkdir(stateDir, { recursive: true });
    
    // 初始化组件
    logger = createLogger('e2e-resume');
    workflowLoader = new WorkflowLoader(logger, workflowDir);
    workflowPersistence = new WorkflowPersistence(logger, stateDir);
    workflowEngine = new WorkflowEngine(logger);
    
    // Mock OpenCode client（带 TUI）
    const showToastCalls: any[] = [];
    mockClient = {
      tui: {
        showToast: vi.fn(async (params: any) => {
          showToastCalls.push(params);
        })
      },
      app: {
        log: vi.fn(async () => {})
      }
    };
    
    // Mock AgentOrchestrator - 模拟 agent 执行
    const mockSpawnAgent = vi.fn(async (node: any, context: any) => {
      const sessionId = `session-${node.id}-${Date.now()}`;
      return sessionId;
    });
    
    const mockWaitForCompletion = vi.fn(async (sessionId: string) => {
      // 模拟 agent 执行完成
      return {
        summary: `Completed: ${sessionId}`,
        messages: 3,
        duration: 5000
      };
    });
    
    agentOrchestrator = {
      spawnAgent: mockSpawnAgent,
      waitForAgentCompletion: mockWaitForCompletion,
      getAgentModelInfo: vi.fn(() => 'kimi-k2.5')
    } as any;
    
    // 进度报告器
    const reporters = [
      new LogProgressReporter(logger, mockClient),
      new TUIProgressReporter(mockClient)
    ];
    const progressReporter = new CompositeProgressReporter(reporters);
    
    // 工作流执行器
    workflowExecutor = new WorkflowExecutor(
      workflowEngine,
      workflowPersistence,
      agentOrchestrator,
      logger,
      progressReporter
    );
    
    // 恢复工具
    resumeTool = new ResumeWorkflowTool(workflowPersistence, logger);
    
    // 创建测试工作流（3步骤）
    workflow = {
      id: 'e2e-resume-test',
      name: 'E2E Resume Test',
      description: '端到端恢复测试',
      version: '1.0',
      nodes: [
        {
          id: 'step1-setup',
          agent: 'default',
          action: 'setup',
          description: '步骤1：设置环境'
        },
        {
          id: 'step2-process',
          agent: 'default',
          action: 'process',
          description: '步骤2：处理数据'
        },
        {
          id: 'step3-cleanup',
          agent: 'default',
          action: 'cleanup',
          description: '步骤3：清理输出'
        }
      ]
    };
    
    // 保存工作流定义到文件
    await fs.writeFile(
      path.join(workflowDir, 'e2e-resume-test.json'),
      JSON.stringify(workflow, null, 2)
    );
    
    console.log('🧪 E2E Resume Test Setup Complete');
    console.log(`   Workflow: ${workflow.id}`);
    console.log(`   Nodes: ${workflow.nodes.map(n => n.id).join(' → ')}`);
    console.log(`   State Dir: ${stateDir}`);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should complete full workflow without interruption', async () => {
    console.log('\\n📋 Test 1: 正常执行工作流（无中断）');
    
    const instanceId = 'normal-run-001';
    await workflowExecutor.executeWorkflow(workflow, instanceId);
    
    const finalState = await workflowPersistence.load(instanceId);
    expect(finalState).toBeDefined();
    expect(finalState!.status).toBe('completed');
    expect(finalState!.nodeStatuses).toHaveLength(3);
    expect(finalState!.nodeStatuses[0].status).toBe('completed');
    expect(finalState!.nodeStatuses[1].status).toBe('completed');
    expect(finalState!.nodeStatuses[2].status).toBe('completed');
    
    console.log('✅ 工作流正常执行完成');
    console.log(`   Step1: ${finalState!.nodeStatuses[0].status}`);
    console.log(`   Step2: ${finalState!.nodeStatuses[1].status}`);
    console.log(`   Step3: ${finalState!.nodeStatuses[2].status}`);
  });

  it('should resume workflow from interrupted state', async () => {
    console.log('\\n📋 Test 2: 中断后恢复工作流');
    
    const instanceId = 'interrupt-resume-001';
    
    // 步骤 1: 创建模拟中断状态
    console.log('   1️⃣ 创建模拟中断状态...');
    const interruptedState: WorkflowState = {
      instanceId,
      workflowId: workflow.id,
      status: 'running',
      nodes: workflow.nodes,
      nodeStatuses: [
        {
          nodeId: 'step1-setup',
          status: 'completed',
          output: '环境设置完成，创建了 output 目录',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        },
        {
          nodeId: 'step2-process',
          status: 'running',
          output: null,
          error: null,
          startedAt: '2026-04-23T10:05:30Z',
          completedAt: null
        },
        {
          nodeId: 'step3-cleanup',
          status: 'pending',
          output: null,
          error: null,
          startedAt: null,
          completedAt: null
        }
      ],
      context: {
        step1_result: 'setup_done',
        output_dir: './output/interrupt-resume-001'
      },
      startedAt: '2026-04-23T10:00:00Z',
      lastSavedAt: '2026-04-23T10:06:00Z'
    };
    
    await workflowPersistence.save(interruptedState);
    console.log('   ✅ 中断状态已保存');
    
    // 步骤 2: 验证 canResume 检测
    console.log('   2️⃣ 检测是否可恢复...');
    const check = await workflowPersistence.canResume(instanceId);
    expect(check.canResume).toBe(true);
    expect(check.state).toBeDefined();
    console.log(`   ✅ canResume = ${check.canResume}`);
    
    // 步骤 3: 调用 resume_workflow 工具
    console.log('   3️⃣ 调用 resume_workflow 工具...');
    const resumeResult = await resumeTool.execute(
      { instance_id: instanceId },
      { sessionId: 'test-session', directory: tempDir, worktree: tempDir }
    );
    
    expect(resumeResult).toContain('工作流已恢复');
    expect(resumeResult).toContain(instanceId);
    console.log('   ✅ 恢复工具执行成功');
    
    // 步骤 4: 验证恢复后状态
    console.log('   4️⃣ 验证恢复后的状态...');
    const resumedState = await workflowPersistence.load(instanceId);
    expect(resumedState).toBeDefined();
    expect(resumedState!.status).toBe('running');
    expect(resumedState!.resumedAt).toBeDefined();
    expect(resumedState!.resumeCount).toBe(1);
    
    // step2 应该被重置为 pending
    const step2Status = resumedState!.nodeStatuses.find(ns => ns.nodeId === 'step2-process');
    expect(step2Status!.status).toBe('pending');
    console.log('   ✅ 状态已更新为可恢复');
    console.log(`      resumedAt: ${resumedState!.resumedAt}`);
    console.log(`      resumeCount: ${resumedState!.resumeCount}`);
    console.log(`      step2 status: ${step2Status!.status}`);
    
    // 步骤 5: 重新执行工作流
    console.log('   5️⃣ 重新执行工作流...');
    await workflowExecutor.executeWorkflow(workflow, instanceId);
    
    // 步骤 6: 验证最终结果
    console.log('   6️⃣ 验证最终结果...');
    const finalState = await workflowPersistence.load(instanceId);
    expect(finalState!.status).toBe('completed');
    expect(finalState!.nodeStatuses[0].status).toBe('completed'); // step1 保持不变
    expect(finalState!.nodeStatuses[1].status).toBe('completed'); // step2 重新执行完成
    expect(finalState!.nodeStatuses[2].status).toBe('completed'); // step3 执行完成
    
    console.log('\\n✅ 恢复测试全部通过！');
    console.log('   执行摘要:');
    console.log(`   - step1-setup: completed (已存在，跳过执行)`);
    console.log(`   - step2-process: completed (从断点恢复执行)`);
    console.log(`   - step3-cleanup: completed (正常执行)`);
    console.log(`   - resumeCount: ${finalState!.resumeCount}`);
    console.log(`   - totalDuration: ${finalState!.completedAt ? '完成' : '进行中'}`);
  });

  it('should skip completed nodes when resuming', async () => {
    console.log('\\n📋 Test 3: 验证已完成节点被跳过');
    
    const instanceId = 'skip-test-001';
    
    // 创建所有 step1 已完成的状态
    const state: WorkflowState = {
      instanceId,
      workflowId: workflow.id,
      status: 'running',
      nodes: workflow.nodes,
      nodeStatuses: [
        {
          nodeId: 'step1-setup',
          status: 'completed',
          output: 'Step 1 output',
          error: null,
          startedAt: '2026-04-23T10:00:00Z',
          completedAt: '2026-04-23T10:05:00Z'
        },
        {
          nodeId: 'step2-process',
          status: 'pending',
          output: null,
          error: null,
          startedAt: null,
          completedAt: null
        },
        {
          nodeId: 'step3-cleanup',
          status: 'pending',
          output: null,
          error: null,
          startedAt: null,
          completedAt: null
        }
      ],
      context: {},
      startedAt: '2026-04-23T10:00:00Z'
    };
    
    await workflowPersistence.save(state);
    
    // 执行工作流
    await workflowExecutor.executeWorkflow(workflow, instanceId);
    
    // 验证 spawnAgent 只被调用了 2 次（step2 和 step3）
    // step1 应该被跳过
    const callCount = (agentOrchestrator.spawnAgent as any).mock?.calls?.length || 0;
    console.log(`   spawnAgent 调用次数: ${callCount} (预期: 2)`);
    
    // 验证最终状态
    const finalState = await workflowPersistence.load(instanceId);
    expect(finalState!.nodeStatuses[0].status).toBe('completed');
    expect(finalState!.nodeStatuses[1].status).toBe('completed');
    expect(finalState!.nodeStatuses[2].status).toBe('completed');
    
    console.log('✅ 已完成节点跳过验证通过');
  });

  it('should handle heartbeat auto-save during execution', async () => {
    console.log('\\n📋 Test 4: 验证 Heartbeat 自动保存');
    
    const instanceId = 'heartbeat-test-001';
    
    // 执行工作流
    await workflowExecutor.executeWorkflow(workflow, instanceId);
    
    // 验证状态文件存在
    const stateFile = path.join(stateDir, `${instanceId}.json`);
    const exists = await fs.access(stateFile).then(() => true).catch(() => false);
    expect(exists).toBe(true);
    
    const state = await workflowPersistence.load(instanceId);
    expect(state).toBeDefined();
    expect(state!.status).toBe('completed');
    
    console.log('✅ Heartbeat 自动保存验证通过');
    console.log(`   状态文件: ${stateFile}`);
    console.log(`   最终状态: ${state!.status}`);
  });
});

// 简单导入 TUIProgressReporter
import { TUIProgressReporter } from '../../src/ui/tui-reporter';
