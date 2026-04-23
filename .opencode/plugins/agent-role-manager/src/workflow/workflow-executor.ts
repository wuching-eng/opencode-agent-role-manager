/**
 * Workflow Executor - Simplified Synchronous Version
 * 工作流执行引擎 - 简化的同步执行版本
 * 
 * 执行策略：同步顺序执行（一个节点完成后才执行下一个）
 * 适用场景：需要确保每个节点完全完成的场景
 * 
 * TODO: Future enhancement - Async parallel execution mode
 * TODO: 未来增强 - 异步并行执行模式（当前为简化版同步顺序执行）
 */

import { 
  WorkflowDefinition, 
  WorkflowState, 
  WorkflowNode, 
  NodeStatus,
  WorkflowStatus
} from '../types';
import { WorkflowEngine } from './workflow-engine';
import { WorkflowPersistence } from './workflow-persistence';
import { AgentOrchestrator } from './agent-orchestrator';
import { Logger } from '../logger';
import { existsSync } from 'fs';
import { IProgressReporter } from '../ui/progress-reporter';

export class WorkflowExecutor {
  // TODO: 未来支持异步执行时恢复使用
  // private activeExecutions: Map<string, AbortController> = new Map();
  private heartbeatTimers: Map<string, ReturnType<typeof setInterval>> = new Map();

  constructor(
    private workflowEngine: WorkflowEngine,
    private workflowPersistence: WorkflowPersistence,
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger,
    private progressReporter?: IProgressReporter
  ) {}

  /**
   * 执行完整工作流（同步顺序执行）
   * 
   * 执行策略：
   * 1. 计算依赖顺序
   * 2. 按顺序执行每个节点
   * 3. 等待节点完全完成后才执行下一个
   * 4. 适合需要确保文件生成完成的场景
   * 
   * TODO: 添加 async executeWorkflowAsync() 方法支持并行执行
   */
  async executeWorkflow(workflow: WorkflowDefinition, instanceId: string, context?: any): Promise<void> {
    this.logger.info('Starting workflow execution (synchronous mode)', { workflowId: workflow.id, instanceId });
    
    // 初始化状态
    let state = await this.workflowPersistence.load(instanceId);
    
    if (!state) {
      state = this.workflowEngine.initializeState(workflow, instanceId);
      if (context) {
        (state as any).context = JSON.parse(JSON.stringify(context));
      }
    }

    // 修复 context 可能为字符串的问题（从 persistence load 回来或被错误传入时）
    if (typeof state.context === 'string') {
      try {
        state.context = JSON.parse(state.context);
      } catch {
        state.context = {};
      }
    }
    if (!state.context || typeof state.context !== 'object') {
      state.context = {};
    }

    try {
      state.status = 'running' as WorkflowStatus;
      await this.workflowPersistence.save(state);

      // 启动心跳定时保存（每30秒）
      this.startHeartbeat(instanceId);

      // 获取拓扑排序的执行顺序
      const executionOrder = this.workflowEngine.getExecutionOrder(workflow);
      this.logger.info('Execution order computed', { instanceId, order: executionOrder });

      // 初始化循环迭代计数器
      if (!state.context._loopIterations) state.context._loopIterations = {};

      // 按顺序执行每个节点（支持循环回退）
      for (let i = 0; i < executionOrder.length; i++) {
        const nodeId = executionOrder[i];
        this.logger.info(`Executing node: ${nodeId}`, { instanceId, nodeId });
        
        let result: any;
        try {
          result = await this.executeNode(nodeId, workflow, state);
          this.logger.info(`Node completed: ${nodeId}`, { instanceId, nodeId });
          
          // 输出进度
          const completed = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
          const total = executionOrder.length;
          const pct = Math.round((completed / total) * 100);
          this.logger.info(`📊 Progress: ${completed}/${total} nodes completed (${pct}%)`, { instanceId });
          
          // 如果是 batch 工作流，输出 batch 进度
          if (state.context?.output_dir) {
            try {
              const { readFileSync } = require('fs');
              const { join } = require('path');
              const manifestPath = join(state.context.output_dir, 'batch-manifest.json');
              if (existsSync(manifestPath)) {
                const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
                if (manifest.total_batches) {
                  const batchPct = Math.round((manifest.current_batch / manifest.total_batches) * 100);
                  this.logger.info(`📚 Batch Progress: ${manifest.current_batch}/${manifest.total_batches} (${batchPct}%)`, { instanceId });
                }
              }
            } catch { /* ignore manifest read errors */ }
          }
        } catch (error) {
          this.logger.error(`Node execution failed: ${nodeId}`, { instanceId, nodeId, error: (error as Error).message });
          
          // 更新节点状态为失败
          const nodeStatus = state.nodeStatuses.find(ns => ns.nodeId === nodeId);
          if (nodeStatus) {
            nodeStatus.status = 'failed' as any;
            nodeStatus.error = (error as Error).message;
            nodeStatus.completedAt = new Date().toISOString();
            await this.workflowPersistence.save(state);
          }
          
          // 继续执行下一个节点
          continue;
        }
        
        // 检查是否需要循环反馈重试
        const loopConfig = workflow.loops?.find(l => l.gateNode === nodeId);
        if (loopConfig && result?.summary !== undefined) {
          const summary = String(result.summary || '').toLowerCase();
          const keywords = (loopConfig.failureKeywords || ['不通过', '失败', 'fail', 'failed', 'error'])
            .map(k => k.toLowerCase());
          const shouldRetry = keywords.some(kw => summary.includes(kw));
          
          if (shouldRetry) {
            const iterKey = `${nodeId}`;
            this.logger.debug('Loop retry check', {
              iterKey,
              currentIter: state.context._loopIterations[iterKey] || 0,
              maxIter: loopConfig.maxIterations || 1
            });
            const currentIter = (state.context._loopIterations[iterKey] || 0) + 1;
            const maxIter = loopConfig.maxIterations || 1;
            
            if (currentIter <= maxIter) {
              this.logger.debug('Setting loop iteration', {
                iterKey,
                currentIter,
                isExtensible: Object.isExtensible(state.context._loopIterations)
              });
              state.context._loopIterations[iterKey] = currentIter;
              this.logger.info(`Loop retry triggered for ${nodeId}`, { 
                instanceId, 
                iteration: currentIter, 
                maxIterations: maxIter,
                resetNodes: loopConfig.resetNodes 
              });
              
              // 重置目标节点为 pending
              for (const resetNodeId of loopConfig.resetNodes) {
                const ns = state.nodeStatuses.find(n => n.nodeId === resetNodeId);
                if (ns) {
                  ns.status = 'pending' as any;
                  ns.startedAt = null;
                  ns.completedAt = null;
                  ns.error = null;
                  ns.output = null;
                }
              }
              
              // 将当前 gate node 也重置为 pending，下次循环会重新执行它
              const gateNs = state.nodeStatuses.find(n => n.nodeId === nodeId);
              if (gateNs) {
                gateNs.status = 'pending' as any;
                gateNs.startedAt = null;
                gateNs.completedAt = null;
                gateNs.error = null;
                gateNs.output = null;
              }
              
              await this.workflowPersistence.save(state);
              
              // 跳回到第一个需要重跑的节点
              const earliestIndex = Math.min(
                ...loopConfig.resetNodes.map(nid => executionOrder.indexOf(nid)).filter(idx => idx >= 0)
              );
              if (earliestIndex >= 0) {
                i = earliestIndex - 1; // -1 因为 for 循环末尾会 i++
                continue;
              }
            } else {
              this.logger.warn(`Loop retry exceeded max iterations for ${nodeId}`, { instanceId, maxIterations: maxIter });
            }
          }
        }
        
        // 重新加载状态以获取最新数据
        const updatedState = await this.workflowPersistence.load(instanceId);
        if (updatedState) {
          state = updatedState;
          // 修复 context 可能为字符串的问题
          if (typeof state.context === 'string') {
            try { state.context = JSON.parse(state.context); } catch { state.context = {}; }
          }
          if (!state.context || typeof state.context !== 'object') state.context = {};
          if (!state.context._loopIterations) state.context._loopIterations = {};
        }
      }

      // 停止心跳定时保存
      this.stopHeartbeat(instanceId);

      // 标记工作流完成
      state.status = 'completed' as WorkflowStatus;
      (state as any).completedAt = new Date().toISOString();
      await this.workflowPersistence.save(state);
      
      // 输出最终完成报告
      const totalNodes = executionOrder.length;
      const completedNodes = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
      const failedNodes = state.nodeStatuses.filter(ns => ns.status === 'failed').length;
      const duration = state.completedAt && state.startedAt 
        ? new Date(state.completedAt).getTime() - new Date(state.startedAt).getTime()
        : 0;
      
      this.logger.info('✅ Workflow execution completed', { 
        instanceId, 
        workflowId: workflow.id,
        totalNodes,
        completedNodes,
        failedNodes,
        durationMs: duration,
        durationSec: Math.round(duration / 1000)
      });
      
      this.logger.info('📋 Node Summary:', { 
        instanceId,
        nodes: state.nodeStatuses.map(ns => ({
          node: ns.nodeId,
          status: ns.status,
          agent: workflow.nodes.find(n => n.id === ns.nodeId)?.agent,
          duration: ns.startedAt && ns.completedAt 
            ? Math.round((new Date(ns.completedAt).getTime() - new Date(ns.startedAt).getTime()) / 1000) + 's'
            : 'N/A'
        }))
      });

      // 报告工作流完成到 UI
      if (this.progressReporter) {
        await this.progressReporter.reportWorkflowProgress({
          instanceId: state.instanceId,
          workflowId: workflow.id,
          workflowName: (workflow as any).name,
          title: `Workflow ${(workflow as any).name || workflow.id} Completed`,
          status: 'completed',
          completedNodes,
          totalNodes,
          failedNodes,
          duration
        });
      }
      
    } catch (error) {
      this.logger.error('Workflow execution failed', { instanceId, error: (error as Error).message });
      state.status = 'failed' as WorkflowStatus;
      await this.workflowPersistence.save(state);

      // 报告工作流失败到 UI
      if (this.progressReporter) {
        await this.progressReporter.reportWorkflowProgress({
          instanceId: state.instanceId,
          workflowId: workflow.id,
          workflowName: (workflow as any).name,
          title: `Workflow ${(workflow as any).name || workflow.id} Failed`,
          status: 'failed',
          completedNodes: state.nodeStatuses.filter(ns => ns.status === 'completed').length,
          totalNodes: executionOrder.length,
          failedNodes: state.nodeStatuses.filter(ns => ns.status === 'failed').length
        });
      }
      throw error;
    } finally {
      // 确保心跳停止
      this.stopHeartbeat(instanceId);
    }
  }

  /**
   * 执行单个节点（同步等待完成）
   */
  private async executeNode(
    nodeId: string, 
    workflow: WorkflowDefinition, 
    state: WorkflowState
  ): Promise<any> {
    const node = workflow.nodes.find(n => n.id === nodeId);
    if (!node) {
      throw new Error(`Node not found: ${nodeId}`);
    }

    const nodeStatus = state.nodeStatuses.find(ns => ns.nodeId === nodeId);
    if (!nodeStatus) {
      throw new Error(`Node status not found: ${nodeId}`);
    }

    // 检查节点是否已完成
    if (nodeStatus.status === 'completed' || nodeStatus.status === 'skipped') {
      this.logger.info(`Node already completed, skipping: ${nodeId}`);
      return nodeStatus.output;
    }

    this.logger.info('Starting node execution', { 
      instanceId: state.instanceId, 
      nodeId, 
      agent: node.agent,
      description: (node as any).description || 'No description'
    });

    // 更新节点状态为运行中
    nodeStatus.status = 'running' as any;
    nodeStatus.startedAt = new Date().toISOString();
    await this.workflowPersistence.save(state);

    // 报告工作流进度到 UI
    if (this.progressReporter) {
      await this.progressReporter.reportWorkflowProgress({
        instanceId: state.instanceId,
        workflowId: workflow.id,
        workflowName: (workflow as any).name,
        title: `Workflow Running`,
        status: 'running',
        currentNode: nodeId,
        completedNodes: state.nodeStatuses.filter(ns => ns.status === 'completed').length,
        totalNodes: workflow.nodes.length,
        failedNodes: state.nodeStatuses.filter(ns => ns.status === 'failed').length
      });
    }

    // 准备上下文（注入当前节点的重试次数，供循环反馈场景使用）
    const loopIterations = (state as any).context?._loopIterations || {};
    // 如果当前节点被某个 gate 节点重置，则继承 gate 节点的迭代次数
    let nodeRetryCount = loopIterations[nodeId] || 0;
    for (const loop of workflow.loops || []) {
      if (loop.resetNodes.includes(nodeId)) {
        nodeRetryCount = Math.max(nodeRetryCount, loopIterations[loop.gateNode] || 0);
      }
    }
    const workflowContext = {
      workflowId: workflow.id,
      workflowName: (workflow as any).name || workflow.id,
      nodeId: node.id,
      nodeName: (node as any).name || node.id,
      agent: node.agent,
      context: {
        ...((state as any).context || {}),
        _currentNodeRetryCount: nodeRetryCount
      },
      outputDir: `./output/${state.instanceId}/${node.id}`,
      instanceId: state.instanceId
    };

    // 创建任务描述
    const taskDescription = this.buildTaskDescription(node, workflowContext);
    this.logger.debug('Task description built', { nodeId, descriptionLength: taskDescription.length });

    try {
      // 启动Agent执行任务（异步非阻塞）
      const sessionId = await this.agentOrchestrator.spawnAgent(
        {
          ...node,
          task: {
            description: taskDescription
          }
        } as any,
        workflowContext
      );

      // 等待 Agent 完成（事件驱动，通过 session.idle hook 触发）
      const timeout = (node as any).timeout ? (node as any).timeout * 1000 : 600000;
      const result = await this.agentOrchestrator.waitForAgentCompletion(sessionId, timeout);

      this.logger.info('Agent task completed for node', { 
        instanceId: state.instanceId, 
        nodeId, 
        sessionId,
        agent: node.agent,
        hasResult: !!result
      });

      // 更新节点状态为完成，并保存结果
      nodeStatus.status = 'completed' as any;
      nodeStatus.completedAt = new Date().toISOString();
      nodeStatus.output = result;
      await this.workflowPersistence.save(state);

      this.logger.info('Node execution completed successfully', { 
        instanceId: state.instanceId, 
        nodeId,
        duration: nodeStatus.completedAt && nodeStatus.startedAt 
          ? new Date(nodeStatus.completedAt).getTime() - new Date(nodeStatus.startedAt).getTime()
          : 0
      });

      // 报告节点完成到 UI
      if (this.progressReporter) {
        const completed = state.nodeStatuses.filter(ns => ns.status === 'completed').length;
        const total = workflow.nodes.length;
        const batchManifestPath = state.context?.output_dir ? `${state.context.output_dir}/batch-manifest.json` : null;
        let batchProgress = undefined;
        if (batchManifestPath && existsSync(batchManifestPath)) {
          try {
            const { readFileSync } = require('fs');
            const manifest = JSON.parse(readFileSync(batchManifestPath, 'utf-8'));
            if (manifest.total_batches) {
              batchProgress = {
                currentBatch: manifest.current_batch,
                totalBatches: manifest.total_batches,
                batchSize: manifest.batch_size
              };
            }
          } catch { /* ignore */ }
        }
        await this.progressReporter.reportWorkflowProgress({
          instanceId: state.instanceId,
          workflowId: workflow.id,
          workflowName: (workflow as any).name,
          title: `Node ${nodeId} Completed`,
          status: 'running',
          currentNode: nodeId,
          completedNodes: completed,
          totalNodes: total,
          failedNodes: state.nodeStatuses.filter(ns => ns.status === 'failed').length,
          batchProgress,
          loopProgress: state.context?._loopIterations
        });

        // 报告 Agent 状态
        await this.progressReporter.reportAgentStatus({
          sessionId,
          nodeId,
          agentId: node.agent,
          status: 'completed',
          title: `Agent ${node.agent}`,
          model: this.agentOrchestrator.getAgentModelInfo(node.agent),
          duration: nodeStatus.completedAt && nodeStatus.startedAt 
            ? new Date(nodeStatus.completedAt).getTime() - new Date(nodeStatus.startedAt).getTime()
            : 0
        });
      }
      
      return result;
    } catch (error) {
      this.logger.error('Node execution failed', { 
        instanceId: state.instanceId, 
        nodeId, 
        error: (error as Error).message 
      });
      
      // 更新节点状态为失败
      nodeStatus.status = 'failed' as any;
      nodeStatus.error = (error as Error).message;
      nodeStatus.completedAt = new Date().toISOString();
      await this.workflowPersistence.save(state);

      // 报告节点失败到 UI
      if (this.progressReporter) {
        await this.progressReporter.reportMessage('error', `Node ${nodeId} failed: ${(error as Error).message}`, {
          instanceId: state.instanceId,
          workflowId: workflow.id
        });
      }
      
      throw error;
    }
  }

  /**
   * 构建任务描述
   * 
   * 根据节点配置和Agent类型生成详细的任务说明
   */
  private buildTaskDescription(node: WorkflowNode, context: any): string {
    let description = `【工作流任务】\n\n`;
    
    // 基本信息
    description += `任务ID: ${node.id}\n`;
    if ((node as any).name) {
      description += `任务名称: ${(node as any).name}\n`;
    }
    description += `执行Agent: ${node.agent}\n`;
    description += `工作流: ${context.workflowName}\n`;
    description += `实例ID: ${context.instanceId}\n\n`;
    
    // 任务描述（支持 {{key}} 模板替换）
    if ((node as any).description) {
      let nodeDesc = (node as any).description;
      if (context.context) {
        nodeDesc = nodeDesc.replace(/\{\{(\w+)\}\}/g, (match: string, key: string) => {
          return context.context[key] !== undefined ? String(context.context[key]) : match;
        });
      }
      description += `【任务描述】\n${nodeDesc}\n\n`;
    }
    
    // Agent类型特定指令
    description += `【执行要求】\n`;
    
    switch (node.agent) {
      case 'frontend-dev':
        description += `你是一名前端开发专家，请创建完整的前端页面。\n\n`;
        description += `具体要求：\n`;
        description += `1. 创建响应式HTML5页面\n`;
        description += `2. 使用现代CSS样式（可内联或外部样式表）\n`;
        description += `3. 确保移动端适配\n`;
        description += `4. 保存到当前工作目录（example/）\n`;
        description += `5. 文件命名为 index.html\n`;
        description += `6. 包含完整的HTML结构（<!DOCTYPE html>、<html>、<head>、<body>）\n`;
        description += `7. 必须使用 write 工具将HTML代码写入文件，不要仅在回复中输出代码\n\n`;
        break;
        
      case 'backend-dev':
        description += `你是一名后端开发专家，请创建API服务。\n\n`;
        description += `具体要求：\n`;
        description += `1. 创建RESTful API端点\n`;
        description += `2. 包含错误处理和验证\n`;
        description += `3. 保存到当前工作目录\n`;
        description += `4. 添加API文档注释\n\n`;
        break;
        
      case 'code-reviewer':
        description += `你是一名代码审查专家，请审查代码质量。\n\n`;
        description += `审查要点：\n`;
        description += `1. 代码规范性（命名、格式）\n`;
        description += `2. 安全性问题（XSS、注入等）\n`;
        description += `3. 性能优化建议\n`;
        description += `4. 架构设计合理性\n\n`;
        break;
        
      case 'test-expert':
        description += `你是一名测试专家，请编写和执行测试。\n\n`;
        description += `具体要求：\n`;
        description += `1. 编写单元测试用例\n`;
        description += `2. 执行功能测试\n`;
        description += `3. 生成测试报告\n`;
        description += `4. 记录发现的bug\n\n`;
        break;
        
      case 'default':
      default:
        description += `你是通用助手，请根据任务描述完成工作。\n\n`;
        description += `注意事项：\n`;
        description += `1. 按照任务描述执行\n`;
        description += `2. 如有文件生成，保存到工作目录\n`;
        description += `3. 完成后确认任务状态\n\n`;
    }
    
    // 关键参数（高亮显示，避免 agent 遗漏）
    if (context.context && Object.keys(context.context).length > 0) {
      const criticalKeys = ['input_file', 'output_dir', 'batch_size', 'outputDir'];
      const hasCritical = criticalKeys.some(k => context.context[k] !== undefined);
      if (hasCritical) {
        description += `【关键参数】\n`;
        for (const key of criticalKeys) {
          if (context.context[key] !== undefined) {
            description += `- ${key}: ${context.context[key]}\n`;
          }
        }
        description += `\n**重要**：以上参数值必须原样使用，不要替换为其他路径。\n\n`;
      }
      description += `【完整上下文信息】\n`;
      description += `${JSON.stringify(context.context, null, 2)}\n\n`;
    }
    
    // 完成确认
    description += `【完成标准】\n`;
    description += `1. 任务执行完毕\n`;
    description += `2. 如有文件生成，文件已保存\n`;
    description += `3. 系统会自动检测完成状态\n\n`;
    
    description += `请开始执行任务。完成后，系统会自动更新任务状态为已完成。`;
    
    return description;
  }

  /**
   * 停止工作流执行
   * 
   * TODO: 异步模式下实现取消功能
   */
  async stopWorkflow(instanceId: string): Promise<void> {
    this.logger.info('Stop workflow requested', { instanceId });
    
    /*
     * TODO: 异步执行模式恢复
     * const controller = this.activeExecutions.get(instanceId);
     * if (controller) {
     *   controller.abort();
     *   this.activeExecutions.delete(instanceId);
     *   this.logger.info('Workflow stopped', { instanceId });
     * }
     */
    
    // 当前同步模式下，只能记录请求，无法中断正在执行的节点
    this.logger.warn('Synchronous mode: cannot stop running workflow immediately', { instanceId });
  }

  /**
   * 检查工作流是否在运行
   * 
   * TODO: 异步模式下返回实际运行状态
   */
  isRunning(instanceId: string): boolean {
    // TODO: 异步模式恢复
    // return this.activeExecutions.has(instanceId);
    
    // 当前同步模式：通过检查状态文件判断是否运行
    return false; // 同步执行完成后立即返回
  }

  /**
   * 启动心跳定时保存（每30秒）
   * 用于防止长时间任务意外中断时丢失进度
   */
  private startHeartbeat(instanceId: string): void {
    // 先停止已有定时器
    this.stopHeartbeat(instanceId);
    
    const timer = setInterval(async () => {
      try {
        const currentState = await this.workflowPersistence.load(instanceId);
        if (currentState && currentState.status === 'running') {
          await this.workflowPersistence.save(currentState);
          this.logger.debug('Heartbeat save', { instanceId });
        }
      } catch (error) {
        this.logger.warn('Heartbeat save failed', { instanceId, error: (error as Error).message });
      }
    }, 30000);
    
    this.heartbeatTimers.set(instanceId, timer);
    this.logger.info('Heartbeat started', { instanceId, intervalSec: 30 });
  }

  /**
   * 停止心跳定时保存
   */
  private stopHeartbeat(instanceId: string): void {
    const timer = this.heartbeatTimers.get(instanceId);
    if (timer) {
      clearInterval(timer);
      this.heartbeatTimers.delete(instanceId);
      this.logger.info('Heartbeat stopped', { instanceId });
    }
  }

}

/**
 * 创建执行器实例
 */
export function createWorkflowExecutor(
  workflowEngine: WorkflowEngine,
  workflowPersistence: WorkflowPersistence,
  agentOrchestrator: AgentOrchestrator,
  logger: Logger,
  progressReporter?: any
): WorkflowExecutor {
  return new WorkflowExecutor(workflowEngine, workflowPersistence, agentOrchestrator, logger, progressReporter);
}
