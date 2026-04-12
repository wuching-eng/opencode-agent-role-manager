/**
 * List Workflows Tool
 * 列出所有可用的工作流定义
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { WorkflowLoader } from '../../workflow/workflow-loader';
import type { Logger } from '../../logger';

export class ListWorkflowsTool extends BaseTool {
  name = 'list_workflows';
  description = '列出所有可用的工作流定义';
  parameters = z.object({});

  constructor(
    private workflowLoader: WorkflowLoader,
    private logger: Logger
  ) {
    super();
  }

  async execute(_args: any, context: ToolContext): Promise<string> {
    this.logger.debug('Tool list_workflows called');

    try {
      const workflows = this.workflowLoader.loadAll();

      if (workflows.length === 0) {
        return '没有可用的工作流定义';
      }

      let output = `共有 ${workflows.length} 个可用工作流：\n\n`;
      
      for (const workflow of workflows) {
        output += `**${workflow.name}** (${workflow.id})\n`;
        if (workflow.description) {
          output += `  ${workflow.description}\n`;
        }
        output += `  版本: ${workflow.version} | 节点数: ${workflow.nodes.length}\n\n`;
      }

      output += '使用 "运行工作流 <id>" 来执行工作流';
      
      return output;
    } catch (error) {
      this.logger.error('list_workflows failed', { error: (error as Error).message });
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
