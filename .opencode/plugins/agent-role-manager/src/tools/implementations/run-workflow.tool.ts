/**
 * Run Workflow Tool
 * 启动工作流执行 - 同步顺序执行模式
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
  description = '启动工作流同步顺序执行（等待所有节点完成）';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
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
    const ctx = args.context || {};
    
    if (!workflowId) {
      return '错误: 请提供 workflow_id 参数\n用法: run_workflow(workflow_id="website-dev")';
    }
    
    try {
      const workflow = this.workflowLoader.load(workflowId);
      if (!workflow) {
        return `错误: 找不到工作流 "${workflowId}"`;
      }

      const newInstanceId = randomUUID();
      
      this.logger.info('Starting synchronous workflow execution', { 
        instanceId: newInstanceId, 
        workflowId: workflow.id 
      });
      
      // 同步执行工作流（会按顺序等待每个节点完成）
      await this.workflowExecutor.executeWorkflow(workflow, newInstanceId, ctx);
      
      // 获取最终状态
      const finalState = await this.workflowPersistence.load(newInstanceId);
      
      this.logger.info('Workflow execution finished', { 
        instanceId: newInstanceId, 
        status: finalState?.status 
      });
      
      // 生成执行报告
      let report = `✅ 工作流执行完成\n`;
      report += `================\n\n`;
      report += `📋 实例 ID: ${newInstanceId}\n`;
      report += `📁 工作流: ${(workflow as any).name || workflow.id}\n`;
      report += `📊 状态: ${finalState?.status || 'unknown'}\n\n`;
      
      // 节点执行详情
      report += `📝 节点执行详情:\n`;
      if (finalState?.nodeStatuses) {
        for (const ns of finalState.nodeStatuses) {
          const statusEmoji = ns.status === 'completed' ? '✅' : 
                             ns.status === 'failed' ? '❌' : '⏳';
          report += `   ${statusEmoji} ${ns.nodeId}: ${ns.status}\n`;
        }
      }
      
      report += `\n💡 所有节点已按顺序同步执行完成。`;
      
      return report;
    } catch (error) {
      this.logger.error('run_workflow failed', { error: (error as Error).message });
      return `❌ 执行失败: ${(error as Error).message}`;
    }
  }
}