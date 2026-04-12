/**
 * Visualize Workflow Tool
 * 生成工作流可视化图表
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { WorkflowVisualizer } from '../../workflow/workflow-visualizer';
import type { Logger } from '../../logger';

export class VisualizeWorkflowTool extends BaseTool {
  name = 'visualize_workflow';
  description = '生成工作流可视化图表';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
    format: z.enum(['text', 'mermaid']).default('text').describe('输出格式')
  });

  constructor(
    private workflowLoader: WorkflowLoader,
    private workflowVisualizer: WorkflowVisualizer,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      const workflow = this.workflowLoader.load(args.workflow_id);
      if (!workflow) {
        return `错误: 找不到工作流 "${args.workflow_id}"`;
      }

      if (args.format === 'mermaid') {
        return this.workflowVisualizer.toMermaid(workflow);
      } else {
        return this.workflowVisualizer.toText(workflow);
      }
    } catch (error) {
      return `可视化失败: ${(error as Error).message}`;
    }
  }
}
