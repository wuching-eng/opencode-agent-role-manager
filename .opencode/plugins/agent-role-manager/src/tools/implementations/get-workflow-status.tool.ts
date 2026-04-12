/**
 * Get Workflow Status Tool
 * 获取工作流状态和进度
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class GetWorkflowStatusTool extends BaseTool {
  name = 'get_workflow_status';
  description = '获取工作流状态和进度';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID')
  });

  constructor(
    private workflowPersistence: WorkflowPersistence,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const state = await this.workflowPersistence.load(args.instance_id);
      if (!state) {
        return `错误: 找不到工作流实例 "${args.instance_id}"`;
      }

      let output = `工作流状态\n============\n`;
      output += `实例 ID: ${state.instanceId}\n`;
      output += `工作流: ${state.workflowId}\n`;
      output += `状态: ${state.status}\n`;
      
      // Get current running node from nodeStatuses
      const currentNode = state.nodeStatuses.find(n => n.status === 'running');
      output += `当前节点: ${currentNode ? currentNode.nodeId : 'N/A'}\n`;
      
      if (state.startedAt) {
        output += `开始时间: ${new Date(state.startedAt).toLocaleString()}\n`;
      }
      
      if (state.completedAt) {
        output += `完成时间: ${new Date(state.completedAt).toLocaleString()}\n`;
      }
      
      output += `\n节点状态:\n`;
      for (const nodeStatus of state.nodeStatuses) {
        output += `  - ${nodeStatus.nodeId}: ${nodeStatus.status}\n`;
      }
      
      return output;
    } catch (error) {
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
