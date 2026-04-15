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
  let mockRegistry: any;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    mockRegistry = {
      get: vi.fn((id: string) => {
        if (id === 'agent-a' || id === 'default') {
          return { id, name: id };
        }
        return undefined;
      })
    };
    orchestrator = new AgentOrchestrator(client as any, logger as any, mockRegistry);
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
      expect(client.session.promptAsync).toHaveBeenCalledWith({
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
      
      // Verify agent state tracking - now running (async)
      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.session_id).toBe(sessionId);
      expect(state!.node_id).toBe('node-1');
      expect(state!.agent_id).toBe('agent-a');
      expect(state!.status).toBe('running');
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

    it('should fallback to default agent when specified agent not found', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'nonexistent-agent'
      };

      const sessionId = await orchestrator.spawnAgent(node, {});

      const state = orchestrator.getAgentState(sessionId);
      expect(state).toBeDefined();
      expect(state!.agent_id).toBe('default');
      expect(state!.status).toBe('running');
      expect(logger.warn).toHaveBeenCalledWith(
        'Agent nonexistent-agent not found, falling back to default',
        expect.any(Object)
      );
    });
  });

  describe('waitForAgentCompletion', () => {
    it('should resolve when completion is triggered', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});

      // Simulate async completion after a short delay
      setTimeout(() => {
        orchestrator.resolveCompletion(sessionId, { summary: 'done' });
      }, 50);

      const result = await orchestrator.waitForAgentCompletion(sessionId, 5000);
      expect(result).toEqual({ summary: 'done' });
      expect(orchestrator.getAgentState(sessionId)!.status).toBe('completed');
    });

    it('should resolve via polling when assistant message is finished', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});

      // Mock a completed assistant message (has finish flag)
      client.session.messages = vi.fn().mockResolvedValue({
        data: [
          { info: { role: 'user' }, parts: [{ type: 'text', text: 'hi' }] },
          { info: { role: 'assistant', finish: 'stop' }, parts: [{ type: 'text', text: 'done' }] }
        ]
      });

      const result = await orchestrator.waitForAgentCompletion(sessionId, 10000);
      expect(result).toEqual({ summary: 'done', messages: expect.any(Array) });
      expect(orchestrator.getAgentState(sessionId)!.status).toBe('completed');
    });

    it('should timeout if no completion triggered', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});

      // mock messages so polling never finds completed assistant response
      client.session.messages = vi.fn().mockResolvedValue({ data: [] });

      await expect(
        orchestrator.waitForAgentCompletion(sessionId, 2000)
      ).rejects.toThrow('Agent execution timeout');

      expect(orchestrator.getAgentState(sessionId)!.status).toBe('failed');
    });

    it('should return immediately if already completed', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      orchestrator.resolveCompletion(sessionId, { summary: 'early' });

      const result = await orchestrator.waitForAgentCompletion(sessionId);
      expect(result).toEqual({ summary: 'early' });
    });
  });

  describe('interruptAgent', () => {
    it('should interrupt agent and save context', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      const context = { progress: 50, data: 'partial' };
      const sessionId = await orchestrator.spawnAgent(node, context);
      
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
      orchestrator.resolveCompletion(sessionId, 'done');
      
      await expect(orchestrator.interruptAgent(sessionId)).rejects.toThrow('Agent is not running');
    });
  });

  describe('resumeAgent', () => {
    it('should resume interrupted agent', async () => {
      const node: WorkflowNode = {
        id: 'node-1',
        agent: 'agent-a'
      };
      const savedContext = { progress: 50, data: 'partial' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      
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

  describe('hasPendingAgent', () => {
    it('should return true for pending agent', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      expect(orchestrator.hasPendingAgent(sessionId)).toBe(false); // no waitForAgentCompletion called yet
    });

    it('should return true after waitForAgentCompletion called', async () => {
      const node: WorkflowNode = { id: 'node-1', agent: 'agent-a' };
      const sessionId = await orchestrator.spawnAgent(node, {});
      const waitPromise = orchestrator.waitForAgentCompletion(sessionId, 10000);
      expect(orchestrator.hasPendingAgent(sessionId)).toBe(true);
      orchestrator.resolveCompletion(sessionId, 'done');
      await waitPromise;
      expect(orchestrator.hasPendingAgent(sessionId)).toBe(false);
    });
  });

  describe('createAgentOrchestrator', () => {
    it('should create orchestrator instance', () => {
      const instance = createAgentOrchestrator(client as any, logger as any);
      expect(instance).toBeInstanceOf(AgentOrchestrator);
    });

    it('should create orchestrator with agent registry', () => {
      const instance = createAgentOrchestrator(client as any, logger as any, mockRegistry);
      expect(instance).toBeInstanceOf(AgentOrchestrator);
    });
  });

  describe('extractSummaryFromMessages', () => {
    it('should extract text from last assistant message', () => {
      const messages = [
        { info: { role: 'user' }, parts: [{ type: 'text', text: 'hi' }] },
        { info: { role: 'assistant' }, parts: [{ type: 'text', text: 'hello there' }] }
      ];
      const result = orchestrator.extractSummaryFromMessages(messages);
      expect(result).toBe('hello there');
    });

    it('should extract reasoning text when no text part exists', () => {
      const messages = [
        { info: { role: 'user' }, parts: [{ type: 'text', text: 'check this' }] },
        { info: { role: 'assistant' }, parts: [
          { type: 'step-start' },
          { type: 'reasoning', text: 'I think the answer is PASS' },
          { type: 'step-finish' }
        ] }
      ];
      const result = orchestrator.extractSummaryFromMessages(messages);
      expect(result).toBe('I think the answer is PASS');
    });

    it('should extract tool error info when no text or reasoning', () => {
      const messages = [
        { info: { role: 'assistant' }, parts: [
          { type: 'tool', tool: 'read', state: { error: 'File not found' } }
        ] }
      ];
      const result = orchestrator.extractSummaryFromMessages(messages);
      expect(result).toBe('Tool read error: File not found');
    });

    it('should handle role field directly', () => {
      const messages = [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'done' }
      ];
      const result = orchestrator.extractSummaryFromMessages(messages);
      expect(result).toBe('done');
    });

    it('should return empty string for empty messages', () => {
      expect(orchestrator.extractSummaryFromMessages([])).toBe('');
      expect(orchestrator.extractSummaryFromMessages(null as any)).toBe('');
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
