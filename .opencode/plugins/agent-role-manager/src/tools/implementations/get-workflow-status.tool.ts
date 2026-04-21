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

      let output = `📊 工作流状态\n================\n`;
      output += `实例 ID: ${state.instanceId}\n`;
      output += `工作流: ${state.workflowId}\n`;
      
      const statusEmoji = state.status === 'completed' ? '✅' : state.status === 'failed' ? '❌' : state.status === 'running' ? '🔄' : '⏳';
      output += `状态: ${statusEmoji} ${state.status}\n`;
      
      // Get current running node from nodeStatuses
      const currentNode = state.nodeStatuses.find(n => n.status === 'running');
      const pendingNodes = state.nodeStatuses.filter(n => n.status === 'pending');
      const completedNodes = state.nodeStatuses.filter(n => n.status === 'completed');
      const failedNodes = state.nodeStatuses.filter(n => n.status === 'failed');
      
      output += `\n📋 节点概览:\n`;
      output += `  已完成: ${completedNodes.length}/${state.nodeStatuses.length}\n`;
      output += `  执行中: ${currentNode ? currentNode.nodeId : '无'}\n`;
      output += `  待执行: ${pendingNodes.length}\n`;
      output += `  失败: ${failedNodes.length}\n`;
      
      // 长工作流 batch 进度检测
      if (state.context && typeof state.context === 'object') {
        // 尝试读取 batch-manifest 路径
        const manifestPath = state.context.output_dir ? 
          `${state.context.output_dir}/batch-manifest.json` : null;
        
        if (manifestPath) {
          try {
            const { readFileSync } = require('fs');
            const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
            if (manifest.total_batches && manifest.current_batch !== undefined) {
              const pct = Math.round((manifest.current_batch / manifest.total_batches) * 100);
              output += `\n📚 Batch 进度:\n`;
              output += `  当前: ${manifest.current_batch} / ${manifest.total_batches} (${pct}%)\n`;
              output += `  每批: ${manifest.batch_size || 'N/A'} 章\n`;
              
              // 进度条
              const barLength = 20;
              const filled = Math.round((manifest.current_batch / manifest.total_batches) * barLength);
              const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
              output += `  [${bar}]\n`;
            }
          } catch {
            // manifest 不存在或不可读，忽略
          }
        }
        
        // 显示循环迭代信息
        if (state.context._loopIterations) {
          const loops = Object.entries(state.context._loopIterations);
          if (loops.length > 0) {
            output += `\n🔄 循环重试次数:\n`;
            for (const [nodeId, count] of loops) {
              output += `  ${nodeId}: ${count} 次\n`;
            }
          }
        }
      }
      
      if (state.startedAt) {
        output += `\n⏱ 开始时间: ${new Date(state.startedAt).toLocaleString()}\n`;
      }
      
      if (state.completedAt) {
        output += `⏱ 完成时间: ${new Date(state.completedAt).toLocaleString()}\n`;
      }
      
      // 详细节点状态
      output += `\n📑 详细节点状态:\n`;
      for (const nodeStatus of state.nodeStatuses) {
        const emoji = nodeStatus.status === 'completed' ? '✅' : 
                     nodeStatus.status === 'failed' ? '❌' : 
                     nodeStatus.status === 'running' ? '🔄' : '⏳';
        output += `  ${emoji} ${nodeStatus.nodeId}: ${nodeStatus.status}`;
        if (nodeStatus.error) {
          output += ` (错误: ${nodeStatus.error.substring(0, 50)}...)`;
        }
        output += `\n`;
      }
      
      return output;
    } catch (error) {
      return `获取失败: ${(error as Error).message}`;
    }
  }
}
