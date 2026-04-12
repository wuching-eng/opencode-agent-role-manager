/**
 * Resume Workflow Tool
 * 恢复暂停的工作流
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class ResumeWorkflowTool extends BaseTool {
  name = 'resume_workflow';
  description = '恢复暂停的工作流';
  parameters = z.object({
    instance_id: z.string().describe('工作流实例ID'),
    from_node: z.string().optional().describe('从指定节点恢复')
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

      state.status = 'running';
      // TODO: Add currentNode support to WorkflowState type if needed
      // if (args.from_node) {
      //   state.currentNode = args.from_node;
      // }
      
      await this.workflowPersistence.save(state);
      
      return `工作流已恢复\n实例 ID: ${args.instance_id}`;
    } catch (error) {
      return `恢复失败: ${(error as Error).message}`;
    }
  }
}
