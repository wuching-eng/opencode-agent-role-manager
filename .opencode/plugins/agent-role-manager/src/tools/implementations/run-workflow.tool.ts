/**
 * Run Workflow Tool
 * 启动或恢复工作流执行
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { WorkflowEngine } from '../../workflow/workflow-engine';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { WorkflowExecutor } from '../../workflow/workflow-executor';
import type { Logger } from '../../logger';
import { randomUUID } from 'crypto';

export class RunWorkflowTool extends BaseTool {
  name = 'run_workflow';
  description = '启动或恢复工作流执行';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
    instance_id: z.string().optional().describe('现有实例ID（恢复时使用）'),
    context: z.record(z.any()).optional().describe('初始上下文变量')
  });

  constructor(
    private workflowLoader: WorkflowLoader,
    private workflowEngine: WorkflowEngine,
    private agentOrchestrator: AgentOrchestrator,
    private workflowPersistence: WorkflowPersistence,
    private workflowExecutor: WorkflowExecutor,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    // 支持多种参数命名方式
    const workflowId = args.workflow_id || args.workflowId || args.id;
    const instanceId = args.instance_id || args.instanceId;
    const ctx = args.context || {};
    
    if (!workflowId) {
      return '错误: 请提供 workflow_id 参数\n用法: run_workflow(workflow_id="website-dev")';
    }
    
    try {
      const workflow = this.workflowLoader.load(workflowId);
      if (!workflow) {
        return `错误: 找不到工作流 "${workflowId}"`;
      }

      let state;

      if (instanceId) {
        state = await this.workflowPersistence.load(instanceId);
        if (!state) {
          return `错误: 找不到工作流实例 "${instanceId}"`;
        }
        
        state.status = 'running';
        await this.workflowPersistence.save(state);
        
        // 恢复执行
        this.workflowExecutor.executeWorkflow(workflow, instanceId, ctx).catch(error => {
          this.logger.error('Workflow resumed but failed', { instanceId, error: (error as Error).message });
        });
        
        this.logger.info('Workflow resumed', { instanceId });
        return `工作流已恢复\n实例 ID: ${instanceId}\n工作流: ${workflow.name || workflow.id}\n当前状态: ${state.status}`;
      } else {
        const newInstanceId = randomUUID();
        
        // 初始化状态
        state = this.workflowEngine.initializeState(workflow, newInstanceId);
        if (ctx && Object.keys(ctx).length > 0) {
          (state as any).context = ctx;
        }
        state.status = 'running';
        
        await this.workflowPersistence.save(state);
        
        // 启动执行（异步）
        this.workflowExecutor.executeWorkflow(workflow, newInstanceId, ctx).catch(error => {
          this.logger.error('Workflow execution failed', { instanceId: newInstanceId, error: (error as Error).message });
        });
        
        this.logger.info('Workflow started', { instanceId: newInstanceId, workflowId: workflow.id });
        
        return `工作流已启动\n实例 ID: ${newInstanceId}\n工作流: ${workflow.name || workflow.id}\n初始节点: ${workflow.nodes[0]?.id || 'N/A'}`;
      }
    } catch (error) {
      this.logger.error('run_workflow failed', { error: (error as Error).message });
      return `启动失败: ${(error as Error).message}`;
    }
  }
}
