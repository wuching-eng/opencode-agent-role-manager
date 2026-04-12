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
2. 如果有文件生成，请保存到当前工作目录
3. 任务完成后，系统会自动检测完成状态
4. 如果遇到困难，请记录错误信息`;

      await this.client.session.prompt({
        path: { id: sessionId },
        body: {
          noReply: false, // Wait for response
          parts: [{
            text: fullPrompt
          }]
        }
      });

      this.logger.info(`Task prompt sent to agent`, { sessionId, nodeId: node.id, taskLength: taskDescription.length });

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
}

export function createAgentOrchestrator(client: any, logger: Logger): AgentOrchestrator {
  return new AgentOrchestrator(client, logger);
}
