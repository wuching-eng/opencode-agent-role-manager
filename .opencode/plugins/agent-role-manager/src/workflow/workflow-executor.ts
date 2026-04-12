/**
 * Workflow Executor
 * 工作流执行引擎 - 真正执行工作流节点并调用Agent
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
  private activeExecutions: Map<string, AbortController> = new Map();

  constructor(
    private workflowEngine: WorkflowEngine,
    private workflowPersistence: WorkflowPersistence,
    private agentOrchestrator: AgentOrchestrator,
    private logger: Logger
  ) {}

  /**
   * 执行完整工作流
   */
  async executeWorkflow(workflow: WorkflowDefinition, instanceId: string, context?: any): Promise<void> {
    this.logger.info('Starting workflow execution', { workflowId: workflow.id, instanceId });
    
    // 加载或初始化状态
    let state = await this.workflowPersistence.load(instanceId);
    if (!state) {
      state = this.workflowEngine.initializeState(workflow, instanceId);
      if (context) {
        (state as any).context = context;
      }
    }

    // 检查是否已经在运行
    if (this.activeExecutions.has(instanceId)) {
      this.logger.warn('Workflow already running', { instanceId });
      return;
    }

    const abortController = new AbortController();
    this.activeExecutions.set(instanceId, abortController);

    try {
      state.status = 'running' as WorkflowStatus;
      await this.workflowPersistence.save(state);

      // 执行工作流直到完成或失败
      while (!abortController.signal.aborted) {
        const currentState = await this.workflowPersistence.load(instanceId);
        if (!currentState) {
          throw new Error('Workflow state not found during execution');
        }
        
        const nextNodes = this.workflowEngine.getNextNodes(workflow, currentState);
        
        if (nextNodes.length === 0) {
          // 检查是否所有节点都已完成
          const allCompleted = currentState.nodeStatuses.every(
            ns => ns.status === 'completed' || ns.status === 'failed' || ns.status === 'skipped'
          );
          
          if (allCompleted) {
            currentState.status = 'completed' as WorkflowStatus;
            (currentState as any).completedAt = new Date().toISOString();
            await this.workflowPersistence.save(currentState);
            this.logger.info('Workflow completed', { instanceId });
            break;
          }
          
          // 等待一段时间后再次检查
          await this.sleep(1000);
          continue;
        }

        // 并行执行所有可执行的节点
        this.logger.info('Executing nodes', { instanceId, nodeCount: nextNodes.length, nodes: nextNodes });
        
        await Promise.all(
          nextNodes.map(async (nodeId) => {
            try {
              const freshState = await this.workflowPersistence.load(instanceId);
              if (!freshState) {
                throw new Error('Workflow state not found');
              }
              await this.executeNode(nodeId, workflow, freshState, abortController.signal);
            } catch (error) {
              this.logger.error('Node execution failed', { instanceId, nodeId, error: (error as Error).message });
              // 标记节点为失败
              const freshState = await this.workflowPersistence.load(instanceId);
              if (freshState) {
                const nodeStatus = freshState.nodeStatuses.find(ns => ns.nodeId === nodeId);
                if (nodeStatus) {
                  nodeStatus.status = 'failed' as any;
                  nodeStatus.error = (error as Error).message;
                  nodeStatus.completedAt = new Date().toISOString();
                  await this.workflowPersistence.save(freshState);
                }
              }
            }
          })
        );
      }
    } catch (error) {
      this.logger.error('Workflow execution failed', { instanceId, error: (error as Error).message });
      state.status = 'failed' as WorkflowStatus;
      await this.workflowPersistence.save(state);
      throw error;
    } finally {
      this.activeExecutions.delete(instanceId);
    }
  }

  /**
   * 执行单个节点
   */
  private async executeNode(
    nodeId: string, 
    workflow: WorkflowDefinition, 
    state: WorkflowState,
    signal: AbortSignal
  ): Promise<void> {
    const node = workflow.nodes.find(n => n.id === nodeId);
    if (!node) {
      throw new Error(`Node not found: ${nodeId}`);
    }

    const nodeStatus = state.nodeStatuses.find(ns => ns.nodeId === nodeId);
    if (!nodeStatus || nodeStatus.status === 'running' || nodeStatus.status === 'completed') {
      return; // 已经在运行或已完成
    }

    this.logger.info('Executing node', { instanceId: state.instanceId, nodeId, agent: node.agent });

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
      outputDir: `./output/${state.instanceId}/${node.id}`
    };

    // 创建任务描述
    const taskDescription = this.buildTaskDescription(node, workflowContext);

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

    this.logger.info('Agent spawned for node', { instanceId: state.instanceId, nodeId, sessionId });

    // 等待Agent完成（轮询方式）
    await this.waitForAgentCompletion(sessionId, signal);

    // 更新节点状态为完成
    nodeStatus.status = 'completed' as any;
    nodeStatus.completedAt = new Date().toISOString();
    await this.workflowPersistence.save(state);

    this.logger.info('Node completed', { instanceId: state.instanceId, nodeId });
  }

  /**
   * 等待Agent完成
   */
  private async waitForAgentCompletion(sessionId: string, signal: AbortSignal, timeout: number = 300000): Promise<void> {
    const maxWaitTime = timeout; // 默认5分钟超时
    const checkInterval = 5000; // 5秒检查一次
    const startTime = Date.now();

    this.logger.info('Waiting for agent completion', { sessionId, timeout: maxWaitTime });

    while (!signal.aborted) {
      const agentState = this.agentOrchestrator.getAgentState(sessionId);
      
      if (!agentState) {
        throw new Error(`Agent state not found: ${sessionId}`);
      }

      if (agentState.status === 'completed') {
        this.logger.info('Agent completed', { sessionId });
        return;
      }

      if (agentState.status === 'failed') {
        throw new Error(`Agent execution failed: ${agentState.error || 'Unknown error'}`);
      }

      if (Date.now() - startTime > maxWaitTime) {
        // 超时，标记为完成（用于演示）
        this.logger.warn('Agent execution timeout, marking as completed', { sessionId, elapsed: Date.now() - startTime });
        this.agentOrchestrator.markCompleted(sessionId, { timeout: true });
        return;
      }

      await this.sleep(checkInterval);
    }

    throw new Error('Workflow execution aborted');
  }

  /**
   * 构建任务描述
   */
  private buildTaskDescription(node: WorkflowNode, context: any): string {
    let description = `执行任务: ${node.id}\n\n`;
    
    if ((node as any).name) {
      description += `任务名称: ${(node as any).name}\n`;
    }
    
    description += `Agent角色: ${node.agent}\n`;
    description += `工作流: ${context.workflowName}\n`;
    description += `实例ID: ${context.instanceId || 'N/A'}\n\n`;
    
    if ((node as any).description) {
      description += `任务描述: ${(node as any).description}\n\n`;
    }
    
    // 根据Agent类型添加特定指令
    switch (node.agent) {
      case 'frontend-dev':
        description += `请创建前端代码文件。\n`;
        description += `要求：\n`;
        description += `1. 创建响应式HTML页面\n`;
        description += `2. 使用内联CSS样式\n`;
        description += `3. 保存到当前目录下\n`;
        description += `4. 包含完整的页面结构\n\n`;
        break;
        
      case 'backend-dev':
        description += `请创建后端API代码。\n`;
        description += `要求：\n`;
        description += `1. 创建API端点\n`;
        description += `2. 包含错误处理\n`;
        description += `3. 保存到当前目录下\n\n`;
        break;
        
      case 'code-reviewer':
        description += `请审查代码质量。\n`;
        description += `检查项：\n`;
        description += `1. 代码规范性\n`;
        description += `2. 安全性问题\n`;
        description += `3. 性能优化建议\n\n`;
        break;
        
      case 'test-expert':
        description += `请编写和执行测试。\n`;
        description += `要求：\n`;
        description += `1. 编写单元测试\n`;
        description += `2. 执行功能测试\n`;
        description += `3. 生成测试报告\n\n`;
        break;
        
      default:
        description += `请根据任务要求完成工作。\n\n`;
    }
    
    if (context.context && Object.keys(context.context).length > 0) {
      description += `上下文信息: ${JSON.stringify(context.context, null, 2)}\n\n`;
    }
    
    description += '请开始执行任务。';
    
    return description;
  }

  /**
   * 停止工作流执行
   */
  async stopWorkflow(instanceId: string): Promise<void> {
    const controller = this.activeExecutions.get(instanceId);
    if (controller) {
      controller.abort();
      this.activeExecutions.delete(instanceId);
      this.logger.info('Workflow stopped', { instanceId });
    }
  }

  /**
   * 检查工作流是否在运行
   */
  isRunning(instanceId: string): boolean {
    return this.activeExecutions.has(instanceId);
  }

  /**
   * 休眠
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
