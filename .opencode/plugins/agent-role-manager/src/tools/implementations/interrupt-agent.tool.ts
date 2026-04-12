/**
 * Interrupt Agent Tool
 * 中断当前 Agent 执行
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { Logger } from '../../logger';

export class InterruptAgentTool extends BaseTool {
  name = 'interrupt_agent';
  description = '中断当前 Agent 执行';
  parameters = z.object({
    session_id: z.string().describe('Agent 会话 ID'),
    save_context: z.boolean().default(true).describe('是否保存上下文')
  });

  constructor(
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      await this.agentOrchestrator.interruptAgent(args.session_id);
      return `Agent 已中断\n会话 ID: ${args.session_id}\n上下文已保存`;
    } catch (error) {
      return `中断失败: ${(error as Error).message}`;
    }
  }
}
