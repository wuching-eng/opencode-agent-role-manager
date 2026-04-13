/**
 * Agent Orchestrator
 * Manages agent lifecycle: spawn, interrupt, resume, terminate
 */

import { Logger } from '../logger';
import { WorkflowNode } from '../types';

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
}

export class AgentOrchestrator {
  private agents: Map<string, AgentState> = new Map();

  constructor(private client: any, private logger: Logger) {}

  async spawnAgent(node: WorkflowNode, context: Record<string, any>): Promise<string> {
    this.logger.info(`Spawning agent for node: ${node.id}`, { nodeId: node.id, agent: node.agent });

    try {
      // Create session via client.session.create
      const response = await this.client.session.create({
        body: {
          metadata: {
            agent: node.agent,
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
        agent_id: node.agent,
        status: 'running',
        started_at: Date.now()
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

      const promptResponse = await this.client.session.prompt({
        path: { id: sessionId },
        body: {
          noReply: false, // Wait for response
          parts: [{
            type: 'text',
            text: fullPrompt
          }]
        }
      });

      // prompt() 返回意味着 Agent 已经完成响应
      agentState.status = 'completed';
      agentState.completed_at = Date.now();
      agentState.output = promptResponse;

      // 记录响应内容以便调试
      const responseText = this.extractResponseText(promptResponse);
      this.logger.info(`Agent task completed`, { 
        sessionId, 
        nodeId: node.id, 
        taskLength: taskDescription.length,
        duration: agentState.completed_at - agentState.started_at,
        responsePreview: responseText?.substring(0, 200) || 'empty'
      });

      return sessionId;
    } catch (error) {
      this.logger.error('Failed to spawn agent', { error, nodeId: node.id });
      throw error;
    }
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

export function createAgentOrchestrator(client: any, logger: Logger): AgentOrchestrator {
  return new AgentOrchestrator(client, logger);
}
