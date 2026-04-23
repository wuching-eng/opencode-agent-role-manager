/**
 * Resume Workflow Tool
 * 恢复暂停或中断的工作流
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class ResumeWorkflowTool extends BaseTool {
  name = 'resume_workflow';
  description = '恢复暂停或中断的工作流，从最后一个保存的状态继续执行';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID'),
    from_node: z.string().optional().describe('从指定节点恢复（可选）')
  });

  constructor(
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const check = await this.workflowPersistence.canResume(args.instance_id);
      
      if (!check.canResume) {
        return `错误: 无法恢复工作流 - ${check.reason}\n实例 ID: ${args.instance_id}`;
      }

      const state = check.state!;
      
      // 更新恢复追踪字段
      state.status = 'running';
      state.resumedAt = new Date().toISOString();
      state.resumeCount = (state.resumeCount || 0) + 1;
      
      // 重置被中断的 running 节点为 pending，以便重新执行
      let resetCount = 0;
      for (const ns of state.nodeStatuses) {
        if (ns.status === 'running') {
          ns.status = 'pending' as any;
          ns.startedAt = null;
          resetCount++;
        }
      }
      
      await this.workflowPersistence.save(state);
      
      this.logger.info('Workflow resumed', { 
        instanceId: args.instance_id, 
        resumeCount: state.resumeCount,
        resetNodes: resetCount 
      });
      
      const completedNodes = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
      const pendingNodes = state.nodeStatuses.filter(ns => ns.status === 'pending').length;
      const failedNodes = state.nodeStatuses.filter(ns => ns.status === 'failed').length;
      
      return `工作流已恢复并准备继续执行
实例 ID: ${args.instance_id}
工作流: ${state.workflowId}
完成节点: ${completedNodes}/${state.nodeStatuses.length}
待执行节点: ${pendingNodes}
失败节点: ${failedNodes}
恢复次数: ${state.resumeCount}

下一步: 调用 run_workflow(workflow_id="${state.workflowId}", instance_id="${args.instance_id}") 继续执行`;
    } catch (error) {
      return `恢复失败: ${(error as Error).message}`;
    }
  }
}
