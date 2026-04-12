/**
 * Resume Agent Tool
 * 恢复被中断的 Agent
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import type { AgentOrchestrator } from '../../workflow/agent-orchestrator';
import type { Logger } from '../../logger';

export class ResumeAgentTool extends BaseTool {
  name = 'resume_agent';
  description = '恢复被中断的 Agent';
  parameters = z.object({
    session_id: z.string().describe('Agent 会话 ID')
  });

  constructor(
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    try {
      await this.agentOrchestrator.resumeAgent(args.session_id);
      return `Agent 已恢复\n会话 ID: ${args.session_id}`;
    } catch (error) {
      return `恢复失败: ${(error as Error).message}`;
    }
  }
}
