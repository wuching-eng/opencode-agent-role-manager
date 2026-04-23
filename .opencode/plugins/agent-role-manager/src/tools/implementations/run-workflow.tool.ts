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
import { PreprocessNovelTool } from './preprocess-novel.tool';
import { randomUUID } from 'crypto';

export class RunWorkflowTool extends BaseTool {
  name = 'run_workflow';
  description = '启动工作流同步顺序执行（等待所有节点完成）';
  parameters = z.object({
    workflow_id: z.string().describe('工作流ID'),
    context: z.record(z.any()).optional().describe('初始上下文变量'),
    instance_id: z.string().optional().describe('恢复已有工作流实例ID（可选）')
  });

  constructor(
    private workflowLoader: WorkflowLoader,
    private workflowEngine: WorkflowEngine,
    private agentOrchestrator: AgentOrchestrator,
    private workflowPersistence: WorkflowPersistence,
    private workflowExecutor: WorkflowExecutor,
    private preprocessTool: PreprocessNovelTool,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    // 参数可能被嵌套在不同层级，尝试多种方式提取
    const params = args.parameters || args.params || args;
    
    // 支持多种参数命名方式
    const workflowId = params.workflow_id || params.workflowId || params.id || params.name;
    let ctx = params.context || params.variables || {};
    
    // OpenCode 可能将整个参数作为 JSON 字符串传递，需要解析
    if (typeof args === 'string') {
      try {
        const parsed = JSON.parse(args);
        if (parsed.workflow_id || parsed.workflowId || parsed.id || parsed.name) {
          return this.execute(parsed, context);
        }
      } catch {
        // ignore
      }
    }
    
    // OpenCode 可能将 context/variables 作为 JSON 字符串传递，需要解析
    if (typeof ctx === 'string') {
      try {
        ctx = JSON.parse(ctx);
      } catch {
        ctx = {};
      }
    }
    
    if (!workflowId) {
      return '错误: 请提供 workflow_id 参数\n用法: run_workflow(workflow_id="website-dev")';
    }
    
    try {
      const workflow = this.workflowLoader.load(workflowId);
      if (!workflow) {
        return `错误: 找不到工作流 "${workflowId}"`;
      }

      let instanceId: string;
      let isResume = false;
      
      if (args.instance_id) {
        // 恢复已有实例
        const existingState = await this.workflowPersistence.load(args.instance_id);
        if (!existingState) {
          return `错误: 找不到工作流实例 "${args.instance_id}"`;
        }
        if (existingState.workflowId !== workflowId) {
          return `错误: 实例 ${args.instance_id} 属于工作流 ${existingState.workflowId}，不匹配 ${workflowId}`;
        }
        instanceId = args.instance_id;
        isResume = true;
        
        // 重置被中断的running节点为pending，以便重新执行
        for (const ns of existingState.nodeStatuses) {
          if (ns.status === 'running') {
            ns.status = 'pending' as any;
            ns.startedAt = null;
          }
        }
        await this.workflowPersistence.save(existingState);
        
        this.logger.info('Resuming workflow execution', { instanceId, workflowId });
      } else {
        instanceId = randomUUID();
        this.logger.info('Starting synchronous workflow execution', { 
          instanceId, 
          workflowId: workflow.id 
        });
      }

      // 对于包含 preprocessor 节点且 context 提供 input_file 的工作流，先直接执行预处理工具
      // 避免 agent 调用工具时参数不一致导致输出目录错误
      const hasPreprocessor = workflow.nodes.some((n: any) => n.id === 'preprocessor');
      if (!isResume && hasPreprocessor && ctx.input_file && ctx.output_dir) {
        this.logger.info('Running deterministic preprocess before workflow', {
          input_file: ctx.input_file,
          output_dir: ctx.output_dir,
          batch_size: ctx.batch_size
        });
        const preResult = await this.preprocessTool.execute({
          input_file: ctx.input_file,
          output_dir: ctx.output_dir,
          batch_size: ctx.batch_size || 30
        }, context);
        this.logger.info('Preprocess result', { result: preResult });
      }
      
      // 同步执行工作流（会按顺序等待每个节点完成）
      await this.workflowExecutor.executeWorkflow(workflow, instanceId, ctx);
      
      // 获取最终状态
      const finalState = await this.workflowPersistence.load(instanceId);
      
      this.logger.info('Workflow execution finished', { 
        instanceId, 
        status: finalState?.status 
      });
      
      // 生成执行报告
      let report = isResume ? `✅ 工作流恢复执行完成\n` : `✅ 工作流执行完成\n`;
      report += `================\n\n`;
      report += `📋 实例 ID: ${instanceId}\n`;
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