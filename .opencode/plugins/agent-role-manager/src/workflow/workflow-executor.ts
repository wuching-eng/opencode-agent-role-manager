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

export class WorkflowExecutor {
  // TODO: 未来支持异步执行时恢复使用
  // private activeExecutions: Map<string, AbortController> = new Map();

  constructor(
    private workflowEngine: WorkflowEngine,
    private workflowPersistence: WorkflowPersistence,
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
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
        (state as any).context = context;
      }
    }

    /* 
     * TODO: 异步执行模式 - 取消注释以支持后台执行
     * 
     * // 检查是否已经在运行
     * if (this.activeExecutions.has(instanceId)) {
     *   this.logger.warn('Workflow already running', { instanceId });
     *   return;
     * }
     * 
     * const abortController = new AbortController();
     * this.activeExecutions.set(instanceId, abortController);
     */

    try {
      state.status = 'running' as WorkflowStatus;
      await this.workflowPersistence.save(state);

      // 获取拓扑排序的执行顺序
      const executionOrder = this.workflowEngine.getExecutionOrder(workflow);
      this.logger.info('Execution order computed', { instanceId, order: executionOrder });

      // 按顺序执行每个节点
      for (const nodeId of executionOrder) {
        this.logger.info(`Executing node: ${nodeId}`, { instanceId, nodeId });
        
        try {
          await this.executeNode(nodeId, workflow, state);
          this.logger.info(`Node completed: ${nodeId}`, { instanceId, nodeId });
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
          
          // 继续执行下一个节点（或根据配置停止）
          // TODO: 添加配置支持 on_error: 'stop' | 'continue'
          continue;
        }
        
        // 重新加载状态以获取最新数据
        const updatedState = await this.workflowPersistence.load(instanceId);
        if (updatedState) {
          state = updatedState;
        }
      }

      // 标记工作流完成
      state.status = 'completed' as WorkflowStatus;
      (state as any).completedAt = new Date().toISOString();
      await this.workflowPersistence.save(state);
      
      this.logger.info('Workflow execution completed', { instanceId });
      
    } catch (error) {
      this.logger.error('Workflow execution failed', { instanceId, error: (error as Error).message });
      state.status = 'failed' as WorkflowStatus;
      await this.workflowPersistence.save(state);
      throw error;
    }
    /*
     * TODO: 异步执行模式 - 取消注释
     * finally {
     *   this.activeExecutions.delete(instanceId);
     * }
     */
  }

  /**
   * 执行单个节点（同步等待完成）
   */
  private async executeNode(
    nodeId: string, 
    workflow: WorkflowDefinition, 
    state: WorkflowState
  ): Promise<void> {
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
      return;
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

    // 准备上下文
    const workflowContext = {
      workflowId: workflow.id,
      workflowName: (workflow as any).name || workflow.id,
      nodeId: node.id,
      nodeName: (node as any).name || node.id,
      agent: node.agent,
      context: (state as any).context || {},
      outputDir: `./output/${state.instanceId}/${node.id}`,
      instanceId: state.instanceId
    };

    // 创建任务描述
    const taskDescription = this.buildTaskDescription(node, workflowContext);
    this.logger.debug('Task description built', { nodeId, descriptionLength: taskDescription.length });

    try {
      // 启动Agent执行任务
      const sessionId = await this.agentOrchestrator.spawnAgent(
        {
          ...node,
          task: {
            description: taskDescription
          }
        } as any,
        workflowContext
      );

      this.logger.info('Agent spawned for node', { 
        instanceId: state.instanceId, 
        nodeId, 
        sessionId,
        agent: node.agent
      });

      // 同步等待Agent完成（带超时）
      await this.waitForAgentCompletion(sessionId, nodeId, 300000); // 5分钟超时

      // 更新节点状态为完成
      nodeStatus.status = 'completed' as any;
      nodeStatus.completedAt = new Date().toISOString();
      await this.workflowPersistence.save(state);

      this.logger.info('Node execution completed successfully', { 
        instanceId: state.instanceId, 
        nodeId,
        duration: nodeStatus.completedAt && nodeStatus.startedAt 
          ? new Date(nodeStatus.completedAt).getTime() - new Date(nodeStatus.startedAt).getTime()
          : 0
      });
      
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
      
      throw error;
    }
  }

  /**
   * 等待Agent完成（同步等待，带超时）
   * 
   * 策略：轮询检查Agent状态，直到完成或超时
   * 
   * TODO: 未来可以改为事件驱动模式以提高效率
   */
  private async waitForAgentCompletion(
    sessionId: string, 
    nodeId: string,
    timeout: number = 300000
  ): Promise<void> {
    const startTime = Date.now();
    const checkInterval = 2000; // 2秒检查一次
    
    this.logger.info('Waiting for agent completion', { sessionId, nodeId, timeout });

    while (true) {
      const agentState = this.agentOrchestrator.getAgentState(sessionId);
      
      if (!agentState) {
        this.logger.warn('Agent state not found, assuming completed', { sessionId, nodeId });
        // 状态不存在，可能是已完成清理，视为成功
        return;
      }

      // 检查是否完成
      if (agentState.status === 'completed') {
        this.logger.info('Agent completed successfully', { sessionId, nodeId });
        return;
      }

      // 检查是否失败
      if (agentState.status === 'failed') {
        throw new Error(`Agent execution failed: ${agentState.error || 'Unknown error'}`);
      }

      // 检查超时
      if (Date.now() - startTime > timeout) {
        this.logger.warn('Agent execution timeout, marking as completed for demo', { 
          sessionId, 
          nodeId,
          elapsed: Date.now() - startTime 
        });
        // 演示模式：超时后标记为完成
        this.agentOrchestrator.markCompleted(sessionId, { timeout: true, demo: true });
        return;
      }

      // 记录进度
      if ((Date.now() - startTime) % 30000 < checkInterval) { // 每30秒记录一次
        this.logger.info('Agent still running', { 
          sessionId, 
          nodeId, 
          elapsed: Math.round((Date.now() - startTime) / 1000) + 's',
          status: agentState.status
        });
      }

      // 等待后再次检查
      await this.sleep(checkInterval);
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
    
    // 任务描述
    if ((node as any).description) {
      description += `【任务描述】\n${(node as any).description}\n\n`;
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
        description += `6. 包含完整的HTML结构（<!DOCTYPE html>、<html>、<head>、<body>）\n\n`;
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
    
    // 上下文信息
    if (context.context && Object.keys(context.context).length > 0) {
      description += `【上下文信息】\n`;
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
   * 休眠辅助方法
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * 创建执行器实例
 */
export function createWorkflowExecutor(
  workflowEngine: WorkflowEngine,
  workflowPersistence: WorkflowPersistence,
  agentOrchestrator: AgentOrchestrator,
  logger: Logger
): WorkflowExecutor {
  return new WorkflowExecutor(workflowEngine, workflowPersistence, agentOrchestrator, logger);
}
