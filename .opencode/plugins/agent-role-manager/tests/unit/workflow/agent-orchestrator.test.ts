/**
 * AgentOrchestrator Unit Tests
 * Tests for agent lifecycle management
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AgentOrchestrator, AgentState, createAgentOrchestrator } from '../../../src/workflow/agent-orchestrator';
import { createMockClient, createMockLogger } from '../../mocks';
import { WorkflowNode } from '../../../src/types';

describe('AgentOrchestrator', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let orchestrator: AgentOrchestrator;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    orchestrator = new AgentOrchestrator(client as any, logger as any);
  });

  describe('spawnAgent', () => {
    it('should spawn agent with context', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a',
        input: { task: 'test-task' }
      };
      const context = { userData: 'test-data', workflowId: 'wf-123' };

      const sessionId = await orchestrator.spawnAgent(node, context);

      expect(sessionId).toBeDefined();
      expect(sessionId).toMatch(/^session-/);
      expect(client.session.create).toHaveBeenCalledWith({
        body: expect.objectContaining({
          metadata: expect.objectContaining({
            agent: 'agent-a',
            node_id: 'node-1',
            context: context
          })
        })
      });
      expect(client.session.prompt).toHaveBeenCalledWith({
        path: { id: sessionId },
        body: expect.objectContaining({
          parts: expect.arrayContaining([
            expect.objectContaining({
              type: 'text',
              text: expect.stringContaining('执行任务')
            })
          ])
        })
      });
      
      // Verify agent state tracking
      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.session_id).toBe(sessionId);
      expect(state!.node_id).toBe('node-1');
      expect(state!.agent_id).toBe('agent-a');
      expect(state!.status).toBe('completed');
      expect(state!.started_at).toBeGreaterThan(0);
    });

    it('should handle spawn errors gracefully', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      
      client.session.create = vi.fn().mockRejectedValue(new Error('Connection failed'));

      await expect(orchestrator.spawnAgent(node, {})).rejects.toThrow('Connection failed');
      expect(logger.error).toHaveBeenCalledWith(
        'Failed to spawn agent',
        expect.any(Object)
      );
    });

    it('should mark agent as completed when prompt returns', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };

      const sessionId = await orchestrator.spawnAgent(node, {});

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('completed');
      expect(state!.completed_at).toBeGreaterThan(0);
      expect(state!.output).toBeDefined();
    });
  });

  describe('interruptAgent', () => {
    it('should interrupt agent and save context', async () => {
      // First spawn an agent
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      const context = { progress: 50, data: 'partial' };
      const sessionId = await orchestrator.spawnAgent(node, context);
      
      // Reset status to running for interrupt test (spawnAgent marks it completed)
      const agentState = orchestrator.getAgentState(sessionId)!;
      agentState.status = 'running';
      
      // Mock the session.get to return current context
      client.session.get = vi.fn().mockResolvedValue({
        data: {
          id: sessionId,
          metadata: {
            context: { ...context, additional: 'data' }
          }
        }
      });

      await orchestrator.interruptAgent(sessionId);

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('interrupted');
      expect(state!.interrupted_at).toBeGreaterThan(0);
      expect(state!.saved_context).toBeDefined();
      expect(logger.info).toHaveBeenCalledWith(
        `Agent interrupted: ${sessionId}`,
        expect.any(Object)
      );
    });

    it('should throw error if agent not found', async () => {
      await expect(orchestrator.interruptAgent('non-existent-session')).rejects.toThrow('Agent not found');
    });

    it('should throw error if agent not running', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      
      // Mark as completed first
      orchestrator.markCompleted(sessionId, 'done');
      
      await expect(orchestrator.interruptAgent(sessionId)).rejects.toThrow('Agent is not running');
    });
  });

  describe('resumeAgent', () => {
    it('should resume interrupted agent', async () => {
      // First spawn and interrupt an agent
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      const savedContext = { progress: 50, data: 'partial' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      
      // Reset status to running for interrupt test (spawnAgent marks it completed)
      const agentState = orchestrator.getAgentState(sessionId)!;
      agentState.status = 'running';
      
      // Manually set up interrupted state with saved context
      client.session.get = vi.fn().mockResolvedValue({
        data: {
          id: sessionId,
          metadata: {
            context: savedContext
          }
        }
      });
      
      await orchestrator.interruptAgent(sessionId);

      // Clear mock calls
      client.session.prompt.mockClear();
      logger.info.mockClear();

      await orchestrator.resumeAgent(sessionId);

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('running');
      expect(state!.resumed_at).toBeGreaterThan(0);
      expect(client.session.prompt).toHaveBeenCalledWith({
        path: { id: sessionId },
        body: expect.objectContaining({
          parts: expect.arrayContaining([
            expect.objectContaining({
              text: expect.stringContaining('Resume task')
            })
          ])
        })
      });
      expect(logger.info).toHaveBeenCalledWith(
        `Agent resumed: ${sessionId}`,
        expect.any(Object)
      );
    });

    it('should throw error if agent not found', async () => {
      await expect(orchestrator.resumeAgent('non-existent-session')).rejects.toThrow('Agent not found');
    });

    it('should throw error if agent not interrupted', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      
      await expect(orchestrator.resumeAgent(sessionId)).rejects.toThrow('Agent is not interrupted');
    });
  });

  describe('terminateAgent', () => {
    it('should terminate agent and clean up', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      const sessionId = await orchestrator.spawnAgent(node, {});

      await orchestrator.terminateAgent(sessionId);

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('failed');
      expect(logger.info).toHaveBeenCalledWith(
        `Agent terminated: ${sessionId}`,
        expect.any(Object)
      );
    });

    it('should handle terminate for non-existent agent gracefully', async () => {
      // Should not throw
      await expect(orchestrator.terminateAgent('non-existent-session')).resolves.not.toThrow();
    });

    it('should clean up session on terminate', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});

      await orchestrator.terminateAgent(sessionId);

      expect(client.session.delete).toHaveBeenCalledWith({
        path: { id: sessionId }
      });
    });
  });

  describe('getAgentState', () => {
    it('should return agent state for valid session', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});

      const state = orchestrator.getAgentState(sessionId);

      expect(state).toBeDefined();
      expect(state!.session_id).toBe(sessionId);
      expect(state!.agent_id).toBe('agent-a');
      expect(state!.node_id).toBe('node-1');
    });

    it('should return null for non-existent session', () => {
      const state = orchestrator.getAgentState('non-existent');
      expect(state).toBeNull();
    });
  });

  describe('markCompleted', () => {
    it('should mark agent as completed with output', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      const output = { result: 'success', data: 'completed-task' };

      orchestrator.markCompleted(sessionId, output);

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('completed');
      expect(state!.output).toEqual(output);
      expect(state!.completed_at).toBeGreaterThan(0);
      expect(logger.info).toHaveBeenCalledWith(
        `Agent completed: ${sessionId}`,
        expect.any(Object)
      );
    });

    it('should handle mark completed for non-existent agent gracefully', () => {
      // Should not throw
      expect(() => orchestrator.markCompleted('non-existent', {})).not.toThrow();
    });
  });

  describe('markFailed', () => {
    it('should mark agent as failed with error message', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      const errorMessage = 'Task execution failed';

      orchestrator.markFailed(sessionId, errorMessage);

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.status).toBe('failed');
      expect(state!.error).toBe(errorMessage);
      expect(state!.completed_at).toBeGreaterThan(0);
      expect(logger.error).toHaveBeenCalledWith(
        `Agent failed: ${sessionId}`,
        expect.any(Object)
      );
    });

    it('should handle mark failed for non-existent agent gracefully', () => {
      // Should not throw
      expect(() => orchestrator.markFailed('non-existent', 'error')).not.toThrow();
    });
  });

  describe('createAgentOrchestrator', () => {
    it('should create orchestrator instance', () => {
      const instance = createAgentOrchestrator(client as any, logger as any);
      expect(instance).toBeInstanceOf(AgentOrchestrator);
    });
  });

  describe('extractResponseText', () => {
    it('should extract text from string response', () => {
      const result = (orchestrator as any).extractResponseText('hello world');
      expect(result).toBe('hello world');
    });

    it('should extract text from nested response object', () => {
      const response = { data: { message: { content: 'nested text' } } };
      const result = (orchestrator as any).extractResponseText(response);
      expect(result).toBe('nested text');
    });

    it('should extract text from parts array', () => {
      const response = { data: { parts: [{ text: 'part text' }] } };
      const result = (orchestrator as any).extractResponseText(response);
      expect(result).toBe('part text');
    });

    it('should fallback to JSON stringify for unknown formats', () => {
      const response = { foo: 'bar' };
      const result = (orchestrator as any).extractResponseText(response);
      expect(result).toContain('foo');
    });

    it('should return null for null response', () => {
      const result = (orchestrator as any).extractResponseText(null);
      expect(result).toBeNull();
    });
  });
});
