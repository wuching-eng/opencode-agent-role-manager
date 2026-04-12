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
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const sessionId = this.getSessionId(context);
    this.logger.info('Tool run_workflow called', { 
      sessionId,
      workflowId: args.workflow_id,
      instanceId: args.instance_id 
    });

    try {
      const workflow = this.workflowLoader.load(args.workflow_id);
      if (!workflow) {
        return `错误: 找不到工作流 "${args.workflow_id}"`;
      }

      let state;

      if (args.instance_id) {
        state = await this.workflowPersistence.load(args.instance_id);
        if (!state) {
          return `错误: 找不到工作流实例 "${args.instance_id}"`;
        }
        
        state.status = 'running';
        await this.workflowPersistence.save(state);
        
        this.logger.info('Workflow resumed', { instanceId: args.instance_id });
        return `工作流已恢复\n实例 ID: ${args.instance_id}\n工作流: ${workflow.name}\n当前状态: ${state.status}`;
      } else {
        const instanceId = randomUUID();
        state = this.workflowEngine.initializeState(workflow, instanceId);
        state.context = args.context || {};
        state.status = 'running';
        
        await this.workflowPersistence.save(state);
        
        this.logger.info('Workflow started', { instanceId, workflowId: workflow.id });
        
        return `工作流已启动\n实例 ID: ${instanceId}\n工作流: ${workflow.name}\n初始节点: ${workflow.nodes[0]?.id || 'N/A'}`;
      }
    } catch (error) {
      this.logger.error('run_workflow failed', { error: (error as Error).message });
      return `启动失败: ${(error as Error).message}`;
    }
  }
}
