/**
 * Pause Workflow Tool
 * 暂停工作流执行
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowPersistence } from '../../workflow/workflow-persistence';
import type { Logger } from '../../logger';

export class PauseWorkflowTool extends BaseTool {
  name = 'pause_workflow';
  description = '暂停工作流执行';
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

      state.status = 'paused';
      await this.workflowPersistence.save(state);
      
      return `工作流已暂停\n实例 ID: ${args.instance_id}`;
    } catch (error) {
      return `暂停失败: ${(error as Error).message}`;
    }
  }
}
