/**
 * Agent Orchestrator
 * Manages agent lifecycle: spawn, interrupt, resume, terminate
 * 支持异步事件驱动完成（promptAsync + session.idle hook）
 */

import { Logger } from '../logger';
import { WorkflowNode } from '../types';
import { AgentRegistry } from '../agent-registry';
import { IProgressReporter } from '../ui/progress-reporter';

export interface AgentState {
  session_id: string;
  node_id: string;
  agent_id: string;
  status: 'running' | 'interrupted' | 'completed' | 'failed';
  started_at: number;
  interrupted_at?: number;
  resumed_at?: number;
  completed_at?: number;
  saved_context?: any;
  output?: any;
  error?: string;
  model_info?: string;
  last_message_count?: number;
  last_check_at?: number;
}

interface CompletionResolver {
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
  timeout: ReturnType<typeof setTimeout>;
}

export class AgentOrchestrator {
  private agents: Map<string, AgentState> = new Map();
  private completionResolvers = new Map<string, CompletionResolver>();
  private healthMonitorInterval: ReturnType<typeof setInterval> | null = null;
  private modelConfig: Record<string, string> = {};

  constructor(
    private client: any,
    private logger: Logger,
    private agentRegistry?: AgentRegistry,
    private progressReporter?: IProgressReporter
  ) {
    // 加载 opencode.json 中的模型配置
    this.loadModelConfig();
  }

  /**
   * 从 opencode.json 加载 agent 模型配置
   */
  private globalModel: string = 'opencode/minimax-m2.5-free';

  private loadModelConfig(): void {
    try {
      const { readFileSync } = require('fs');
      const { join } = require('path');
      const { existsSync } = require('fs');
      const configPath = join(process.cwd(), 'opencode.json');
      if (existsSync(configPath)) {
        const config = JSON.parse(readFileSync(configPath, 'utf-8'));
        if (config.model) {
          this.globalModel = config.model;
        }
        if (config.agent) {
          for (const [agentId, agentConf] of Object.entries(config.agent)) {
            if (typeof agentConf === 'object' && (agentConf as any).model) {
              this.modelConfig[agentId] = (agentConf as any).model;
            }
          }
        }
      }
    } catch (error) {
      this.logger.warn('Failed to load model config from opencode.json', { error: (error as Error).message });
    }
  }

  /**
   * 获取 Agent 的模型信息
   */
  getAgentModelInfo(agentId: string): string {
    return this.modelConfig[agentId] || `default (${this.globalModel})`;
  }

  /**
   * 启动健康监控轮询
   * 每 10 秒检查一次所有 running 状态的 session
   */
  startHealthMonitor(intervalMs = 10000): void {
    if (this.healthMonitorInterval) {
      this.logger.info('Health monitor already running');
      return;
    }

    this.logger.info('Starting health monitor', { intervalMs });
    this.healthMonitorInterval = setInterval(async () => {
      await this.checkRunningAgentsHealth();
    }, intervalMs);
  }

  /**
   * 停止健康监控轮询
   */
  stopHealthMonitor(): void {
    if (this.healthMonitorInterval) {
      clearInterval(this.healthMonitorInterval);
      this.healthMonitorInterval = null;
      this.logger.info('Health monitor stopped');
    }
  }

  /**
   * 检查所有 running agent 的健康状态
   */
  private async checkRunningAgentsHealth(): Promise<void> {
    const runningAgents = Array.from(this.agents.values()).filter(a => a.status === 'running');
    if (runningAgents.length === 0) return;

    this.logger.info(`[HealthCheck] Checking ${runningAgents.length} running agents`);

    for (const agent of runningAgents) {
      try {
        // 获取 session 消息
        const messages = await this.client.session.messages({
          path: { id: agent.session_id },
          query: { limit: 3 }
        });

        const msgData = messages.data || [];
        const currentCount = msgData.length;
        const lastMsg = msgData[msgData.length - 1];

        // 检查是否有新消息
        const hasNewMessages = agent.last_message_count === undefined || currentCount > agent.last_message_count;
        const lastMsgRole = lastMsg?.info?.role || lastMsg?.role || 'unknown';
        const lastMsgSummary = this.extractSummaryFromMessages(msgData).substring(0, 100);

        if (hasNewMessages) {
          this.logger.info(`[HealthCheck] Agent ${agent.agent_id} (node: ${agent.node_id}) is active`, {
            sessionId: agent.session_id,
            messages: currentCount,
            lastRole: lastMsgRole,
            lastMessage: lastMsgSummary,
            model: agent.model_info
          });
        } else {
          this.logger.info(`[HealthCheck] Agent ${agent.agent_id} (node: ${agent.node_id}) no new messages`, {
            sessionId: agent.session_id,
            messages: currentCount,
            elapsed: Date.now() - (agent.last_check_at || agent.started_at),
            model: agent.model_info
          });
        }

        // 更新状态
        agent.last_message_count = currentCount;
        agent.last_check_at = Date.now();

      } catch (error) {
        this.logger.warn(`[HealthCheck] Failed to check agent ${agent.agent_id}`, {
          sessionId: agent.session_id,
          error: (error as Error).message
        });
      }
    }
  }

  async spawnAgent(node: WorkflowNode, context: Record<string, any>): Promise<string> {
    // Agent 降级：如果指定 agent 不存在，回退到 default
    let agentId = node.agent;
    if (this.agentRegistry && !this.agentRegistry.get(agentId)) {
      this.logger.warn(`Agent ${agentId} not found, falling back to default`, { nodeId: node.id });
      agentId = 'default';
    }

    // 获取模型信息
    const modelInfo = this.getAgentModelInfo(agentId);
    this.logger.info(`Spawning agent for node: ${node.id}`, { 
      nodeId: node.id, 
      agent: agentId,
      model: modelInfo 
    });

    try {
      // Create session via client.session.create
      const response = await this.client.session.create({
        body: {
          metadata: {
            agent: agentId,
            node_id: node.id,
            context: context
          }
        }
      });

      const sessionId = response.data.id;

      // Track agent state
      const agentState: AgentState = {
        session_id: sessionId,
        node_id: node.id,
        agent_id: agentId,
        status: 'running',
        started_at: Date.now(),
        model_info: modelInfo
      };

      this.agents.set(sessionId, agentState);

      // Send task prompt - use detailed task description if available
      const taskDescription = (node as any).task?.description || `执行任务: ${node.id}`;
      const fullPrompt = `${taskDescription}

重要提示:
1. 请完成上述任务
2. 如果有文件生成，必须使用 write/edit 等工具保存到当前工作目录，不要仅在回复中输出代码
3. 任务完成后，系统会自动检测完成状态
4. 如果遇到困难，请记录错误信息
5. 当前工作目录是: ${process.cwd()}`;

      // 使用异步 prompt，立即返回不阻塞
      await this.client.session.promptAsync({
        path: { id: sessionId },
        body: {
          noReply: false,
          parts: [{
            type: 'text',
            text: fullPrompt
          }]
        }
      });

      this.logger.info(`Agent task dispatched asynchronously`, { 
        sessionId, 
        nodeId: node.id, 
        taskLength: taskDescription.length
      });

      return sessionId;
    } catch (error) {
      this.logger.error('Failed to spawn agent', { error, nodeId: node.id });
      throw error;
    }
  }

  /**
   * 等待 Agent 完成
   * 优先通过外部 hook（session.idle / message.updated）触发，
   * 若未收到事件则启动轮询兜底（OpenCode 子 session 不一定会推送 idle 事件）
   */
  async waitForAgentCompletion(sessionId: string, timeoutMs = 600000): Promise<any> {
    const agent = this.agents.get(sessionId);
    if (!agent) {
      throw new Error(`Agent not found: ${sessionId}`);
    }

    // 如果已经完成，直接返回
    if (agent.status === 'completed') {
      return agent.output;
    }
    if (agent.status === 'failed') {
      throw new Error(`Agent execution failed: ${agent.error || 'Unknown error'}`);
    }

    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      let pollInterval: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      };

      const timeout = setTimeout(() => {
        cleanup();
        this.completionResolvers.delete(sessionId);
        agent.status = 'failed';
        agent.error = 'Timeout waiting for agent completion';
        agent.completed_at = Date.now();
        reject(new Error(`Agent execution timeout: ${sessionId}`));
      }, timeoutMs);

      // 注册 resolver，供外部 hook 调用
      this.completionResolvers.set(sessionId, {
        resolve: (value: any) => {
          clearTimeout(timeout);
          cleanup();
          resolve(value);
        },
        reject: (reason?: any) => {
          clearTimeout(timeout);
          cleanup();
          reject(reason);
        },
        timeout
      });

      // 轮询兜底：每 5 秒检查一次 session 消息状态
      pollInterval = setInterval(async () => {
        try {
          // 已超时或被 resolve 则停止
          if (!this.completionResolvers.has(sessionId)) {
            cleanup();
            return;
          }

          const messages = await this.client.session.messages({
            path: { id: sessionId },
            query: { limit: 5 }
          });

          const msgData = messages.data || [];
          // 判断 assistant 是否真正完成：取最后一条 assistant 消息，检查 finish/completed/step-finish
          const assistantMessages = msgData.filter((m: any) =>
            m.info?.role === 'assistant' || m.role === 'assistant'
          );
          if (assistantMessages.length > 0) {
            const lastAssistant = assistantMessages[assistantMessages.length - 1];
            const isFinished = lastAssistant.info?.finish ||
                               lastAssistant.info?.time?.completed ||
                               (lastAssistant.parts || []).some((p: any) => p.type === 'step-finish');

            if (isFinished) {
              this.logger.info(`Poll detected agent completion`, { sessionId, elapsed: Date.now() - startTime });
              const summary = this.extractSummaryFromMessages(msgData);
              this.resolveCompletion(sessionId, { summary, messages: msgData });
            }
          }
        } catch (error) {
          this.logger.debug(`Poll check failed for session`, { sessionId, error: (error as Error).message });
        }
      }, 5000);
    });
  }

  /**
   * 由外部 hook（如 session.idle）调用，标记 Agent 已完成
   */
  resolveCompletion(sessionId: string, output: any): void {
    const resolver = this.completionResolvers.get(sessionId);
    if (resolver) {
      clearTimeout(resolver.timeout);
      resolver.resolve(output);
      this.completionResolvers.delete(sessionId);
    }
    this.markCompleted(sessionId, output);
  }

  /**
   * 检查指定 session 是否正在等待完成
   */
  hasPendingAgent(sessionId: string): boolean {
    return this.completionResolvers.has(sessionId);
  }

  async interruptAgent(sessionId: string): Promise<void> {
    this.logger.info(`Interrupting agent: ${sessionId}`);

    const agent = this.agents.get(sessionId);
    if (!agent) {
      throw new Error(`Agent not found: ${sessionId}`);
    }

    if (agent.status !== 'running') {
      throw new Error(`Agent is not running: ${sessionId}`);
    }

    try {
      // Get current context from session
      const response = await this.client.session.get({
        path: { id: sessionId }
      });

      // Save current context
      agent.saved_context = response.data.metadata?.context || {};
      agent.interrupted_at = Date.now();
      agent.status = 'interrupted';

      this.logger.info(`Agent interrupted: ${sessionId}`, { sessionId });
    } catch (error) {
      this.logger.error(`Failed to interrupt agent: ${sessionId}`, { error });
      throw error;
    }
  }

  async resumeAgent(sessionId: string): Promise<void> {
    this.logger.info(`Resuming agent: ${sessionId}`);

    const agent = this.agents.get(sessionId);
    if (!agent) {
      throw new Error(`Agent not found: ${sessionId}`);
    }

    if (agent.status !== 'interrupted') {
      throw new Error(`Agent is not interrupted: ${sessionId}`);
    }

    try {
      // Restore context
      if (agent.saved_context) {
        await this.client.session.update({
          path: { id: sessionId },
          body: {
            metadata: {
              context: agent.saved_context
            }
          }
        });
      }

      // Mark as running
      agent.resumed_at = Date.now();
      agent.status = 'running';

      // Send resume prompt
      await this.client.session.prompt({
        path: { id: sessionId },
        body: {
          parts: [{
            text: `Resume task. Previous context: ${JSON.stringify(agent.saved_context || {})}`
          }]
        }
      });

      this.logger.info(`Agent resumed: ${sessionId}`, { sessionId });
    } catch (error) {
      this.logger.error(`Failed to resume agent: ${sessionId}`, { error });
      throw error;
    }
  }

  async terminateAgent(sessionId: string): Promise<void> {
    this.logger.info(`Terminating agent: ${sessionId}`);

    const agent = this.agents.get(sessionId);
    if (!agent) {
      this.logger.warn(`Attempted to terminate non-existent agent: ${sessionId}`);
      return;
    }

    try {
      // 如果有等待中的 promise，先 reject
      const resolver = this.completionResolvers.get(sessionId);
      if (resolver) {
        clearTimeout(resolver.timeout);
        resolver.reject(new Error(`Agent terminated: ${sessionId}`));
        this.completionResolvers.delete(sessionId);
      }

      // Mark as failed
      agent.status = 'failed';
      agent.completed_at = Date.now();

      // Clean up - delete session
      await this.client.session.delete({
        path: { id: sessionId }
      });

      this.logger.info(`Agent terminated: ${sessionId}`, { sessionId });
    } catch (error) {
      this.logger.error(`Failed to terminate agent: ${sessionId}`, { error });
      // Don't throw - termination should be best-effort
    }
  }

  getAgentState(sessionId: string): AgentState | null {
    return this.agents.get(sessionId) || null;
  }

  markCompleted(sessionId: string, output: any): void {
    const agent = this.agents.get(sessionId);
    if (!agent) {
      this.logger.warn(`Attempted to mark non-existent agent as completed: ${sessionId}`);
      return;
    }

    agent.status = 'completed';
    agent.output = output;
    agent.completed_at = Date.now();

    this.logger.info(`Agent completed: ${sessionId}`, { sessionId, output });

    // 报告到 UI
    if (this.progressReporter) {
      this.progressReporter.reportAgentStatus({
        sessionId,
        nodeId: agent.node_id,
        agentId: agent.agent_id,
        status: 'completed',
        model: agent.model_info,
        duration: agent.completed_at - agent.started_at
      }).catch(() => {});
    }
  }

  private extractResponseText(response: any): string | null {
    if (!response) return null;
    if (typeof response === 'string') return response;
    if (response.data?.message?.content) return response.data.message.content;
    if (response.data?.content) return response.data.content;
    if (response.data?.parts?.[0]?.text) return response.data.parts[0].text;
    if (response.message?.content) return response.message.content;
    if (response.content) return response.content;
    if (response.text) return response.text;
    return JSON.stringify(response).substring(0, 500);
  }

  /**
   * 从消息历史中生成摘要（取最近一条 assistant 消息）
   */
  extractSummaryFromMessages(messages: any[]): string {
    if (!messages || messages.length === 0) return '';
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.info?.role === 'assistant' || msg.role === 'assistant') {
        const parts = msg.parts || [];
        // OpenCode 中 text 类型直接文本
        const texts = parts.filter((p: any) => p.type === 'text').map((p: any) => p.text);
        if (texts.length > 0) {
          return texts.join('\n').substring(0, 1000);
        }
        // OpenCode 中 reasoning 类型包含模型思考过程与结论
        const reasonings = parts.filter((p: any) => p.type === 'reasoning').map((p: any) => p.text).filter(Boolean);
        if (reasonings.length > 0) {
          return reasonings.join('\n').substring(0, 1000);
        }
        // 工具调用结果（如 read 失败、write 成功等）
        const toolResults = parts
          .filter((p: any) => p.type === 'tool')
          .map((p: any) => {
            if (p.state?.error) return `Tool ${p.tool} error: ${p.state.error}`;
            if (p.state?.status) return `Tool ${p.tool} ${p.state.status}`;
            return '';
          })
          .filter(Boolean);
        if (toolResults.length > 0) {
          return toolResults.join('\n').substring(0, 1000);
        }
        if (msg.info?.content) return msg.info.content.substring(0, 1000);
        if (msg.content) return msg.content.substring(0, 1000);
      }
    }
    return '';
  }

  markFailed(sessionId: string, error: string): void {
    const agent = this.agents.get(sessionId);
    if (!agent) {
      this.logger.warn(`Attempted to mark non-existent agent as failed: ${sessionId}`);
      return;
    }

    agent.status = 'failed';
    agent.error = error;
    agent.completed_at = Date.now();

    this.logger.error(`Agent failed: ${sessionId}`, { sessionId, error });

    // 报告到 UI
    if (this.progressReporter) {
      this.progressReporter.reportAgentStatus({
        sessionId,
        nodeId: agent.node_id,
        agentId: agent.agent_id,
        status: 'failed',
        model: agent.model_info,
        duration: agent.completed_at - agent.started_at
      }).catch(() => {});
    }
  }

  /**
   * 获取真实会话状态 - 通过 OpenCode client 查询
   */
  async getRealSessionStatus(sessionId: string): Promise<'running' | 'completed' | 'failed' | 'unknown'> {
    try {
      const session = await this.client.session.get({
        path: { id: sessionId }
      });
      
      if (!session || !session.data) {
        return 'unknown';
      }

      const sessionData = session.data;
      
      // 检查会话是否完成 - 通过多种方式判断
      if (sessionData.status === 'completed' || sessionData.status === 'done') {
        return 'completed';
      }
      
      if (sessionData.status === 'failed' || sessionData.status === 'error') {
        return 'failed';
      }

      // 检查是否有完成标志
      if (sessionData.completedAt || sessionData.finishedAt) {
        return 'completed';
      }

      // 检查消息状态 - 如果有 assistant 回复可能表示完成了主要任务
      if (sessionData.messages && Array.isArray(sessionData.messages)) {
        const lastMessage = sessionData.messages[sessionData.messages.length - 1];
        if (lastMessage && lastMessage.role === 'assistant') {
          // 有回复，可能完成了
          return 'completed';
        }
      }

      return 'running';
    } catch (error) {
      this.logger.warn('Failed to get real session status', { sessionId, error: (error as Error).message });
      return 'unknown';
    }
  }
}

export function createAgentOrchestrator(client: any, logger: Logger, agentRegistry?: AgentRegistry, progressReporter?: any): AgentOrchestrator {
  return new AgentOrchestrator(client, logger, agentRegistry, progressReporter);
}
