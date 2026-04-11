/**
 * 重构后架构的集成测试
 * 测试各层之间的交互
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createOpenCodeClient } from '../../src/core/opencode-client';
import { createSessionManager } from '../../src/core/session-manager';
import { createEventBus } from '../../src/core/event-bus';
import { createAgentRegistry } from '../../src/agents/agent-registry';
import { createToolRegistry } from '../../src/tools/tool-registry';
import { createPromptInjector } from '../../src/prompts/prompt-injector';
import { createMockClient, createMockLogger } from '../mocks';

const mockConfig = {
  agents: {
    default: {
      id: 'default',
      name: '通用助手',
      system_prompt: '你是通用助手',
      skills: ['general']
    },
    frontend: {
      id: 'frontend',
      name: '前端开发',
      system_prompt: '你是前端开发',
      skills: ['react', 'typescript'],
      task_templates: {
        create_component: '创建组件：{name}'
      }
    },
    backend: {
      id: 'backend',
      name: '后端开发',
      system_prompt: '你是后端开发',
      skills: ['python', 'api']
    }
  },
  plugin: {
    default_agent: 'default',
    subagent_auto_init: true
  }
};

describe('Integration Tests (Refactored Architecture)', () => {
  let mockClient: any;
  let logger: any;
  let opencodeClient: any;
  let sessionManager: any;
  let eventBus: any;
  let agentRegistry: any;
  let toolRegistry: any;
  let promptInjector: any;

  beforeEach(() => {
    mockClient = createMockClient();
    logger = createMockLogger();
    
    // Initialize all layers
    opencodeClient = createOpenCodeClient(mockClient, logger);
    sessionManager = createSessionManager(opencodeClient, logger);
    eventBus = createEventBus(logger);
    agentRegistry = createAgentRegistry(logger);
    agentRegistry.initialize(mockConfig);
    toolRegistry = createToolRegistry(logger);
    promptInjector = createPromptInjector(logger);
  });

  describe('Core + Agents Integration', () => {
    it('should initialize all layers correctly', () => {
      expect(opencodeClient.isAvailable()).toBe(true);
      expect(agentRegistry.size()).toBe(3);
      expect(toolRegistry.size()).toBe(0); // No tools registered yet
    });

    it('should handle session lifecycle with agent assignment', async () => {
      // Create session
      const session = await mockClient.session.create({
        body: { title: 'Test Session' }
      });
      
      // Set agent
      await sessionManager.setCurrentAgent(session.data.id, 'frontend');
      
      // Verify
      const agent = await sessionManager.getCurrentAgent(session.data.id);
      expect(agent).toBe('frontend');
      
      // Get agent details from registry
      const agentDetails = agentRegistry.get(agent!);
      expect(agentDetails?.name).toBe('前端开发');
    });
  });

  describe('Event System Integration', () => {
    it('should handle session:created event chain', async () => {
      const events: string[] = [];
      
      // Register event handlers
      eventBus.on('session:created', async (input) => {
        events.push(`created:${input.sessionId}`);
        await sessionManager.setCurrentAgent(input.sessionId, 'default');
      });

      eventBus.on('message:updated', async (input) => {
        events.push(`message:${input.sessionId}`);
      });

      // Emit session:created
      await eventBus.emit('session:created', { sessionId: 'test-1' }, {});
      
      // Verify agent was set
      const agent = await sessionManager.getCurrentAgent('test-1');
      expect(agent).toBe('default');
      expect(events).toContain('created:test-1');
    });

    it('should propagate errors without breaking other handlers', async () => {
      const successHandler = jest.fn();
      const errorHandler = jest.fn().mockRejectedValue(new Error('Handler error'));
      
      eventBus.on('session:created', errorHandler);
      eventBus.on('session:created', successHandler);
      
      // Should not throw
      await expect(
        eventBus.emit('session:created', {}, {})
      ).resolves.not.toThrow();
      
      expect(errorHandler).toHaveBeenCalled();
      expect(successHandler).toHaveBeenCalled();
    });
  });

  describe('Agent Switching Flow', () => {
    it('should handle complete agent switch flow', async () => {
      const sessionId = 'test-session';
      
      // Initial state
      await sessionManager.setCurrentAgent(sessionId, 'default');
      
      // Simulate @frontend switch
      const message = '@frontend Create a component';
      const switchMatch = promptInjector.extractAgentSwitch(message);
      
      expect(switchMatch).not.toBeNull();
      expect(switchMatch!.agent).toBe('frontend');
      expect(switchMatch!.cleanedContent).toBe('Create a component');
      
      // Perform switch
      await sessionManager.setCurrentAgent(sessionId, switchMatch!.agent);
      
      // Verify
      const current = await sessionManager.getCurrentAgent(sessionId);
      expect(current).toBe('frontend');
      
      // Check history
      const history = await sessionManager.getAgentHistory(sessionId);
      expect(history).toHaveLength(2);
    });

    it('should inject correct prompt after switch', async () => {
      const sessionId = 'test-session';
      await sessionManager.setCurrentAgent(sessionId, 'frontend');
      
      const agent = agentRegistry.get('frontend');
      const context: any[] = [];
      
      // Inject prompt
      const result = promptInjector.inject(context, agent!);
      
      expect(result).toHaveLength(1);
      expect(result[0].role).toBe('system');
      expect(result[0].content).toContain('前端开发');
      expect(result[0].content).toContain('react');
    });
  });

  describe('SubAgent Creation Flow', () => {
    it('should create subagent with inherited role', async () => {
      const parentId = 'parent-session';
      await sessionManager.setCurrentAgent(parentId, 'backend');
      
      // Create subagent
      const subagent = await sessionManager.createSubAgent(
        parentId,
        'Test SubAgent',
        { inherit: true }
      );
      
      // Verify parent reference
      await sessionManager.setInheritedFrom(subagent.id, parentId);
      const inheritedFrom = await sessionManager.getInheritedFrom(subagent.id);
      
      expect(inheritedFrom).toBe(parentId);
    });

    it('should handle task injection to subagent', async () => {
      const subagentId = 'sub-1';
      const taskDescription = 'Implement API endpoint';
      
      // Send task
      await mockClient.session.prompt({
        path: { id: subagentId },
        body: {
          noReply: true,
          parts: [{ type: 'text', text: taskDescription }]
        }
      });
      
      // Verify
      const session = mockClient._getSession(subagentId);
      expect(session.messages).toHaveLength(1);
      expect(session.messages[0].content).toBe(taskDescription);
      expect(session.messages[0].noReply).toBe(true);
    });
  });

  describe('Complex Workflow', () => {
    it('should handle multi-agent workflow', async () => {
      const workflowSession = 'workflow-1';
      const events: string[] = [];
      
      // Register handlers
      eventBus.on('session:created', async (input) => {
        events.push('session-created');
        if (!input.parentSessionId) {
          // Main session
          await sessionManager.setCurrentAgent(input.sessionId, 'default');
        }
      });

      eventBus.on('message:updated', async (input, output) => {
        events.push('message-updated');
        
        // Check for agent switch
        const match = promptInjector.extractAgentSwitch(input.message?.content || '');
        if (match && agentRegistry.has(match.agent)) {
          await sessionManager.setCurrentAgent(input.sessionId, match.agent);
          if (output.message) {
            output.message.content = match.cleanedContent;
          }
        }
        
        // Inject prompt
        const currentAgent = await sessionManager.getCurrentAgent(input.sessionId);
        if (currentAgent && output.context) {
          const agent = agentRegistry.get(currentAgent);
          if (agent) {
            output.context = promptInjector.inject(output.context, agent);
          }
        }
      });

      // Execute workflow
      await eventBus.emit('session:created', { sessionId: workflowSession }, {});
      
      await eventBus.emit('message:updated', {
        sessionId: workflowSession,
        message: { role: 'user', content: '@frontend Create UI' }
      }, { context: [], message: { content: '@frontend Create UI' } });
      
      // Verify
      const current = await sessionManager.getCurrentAgent(workflowSession);
      expect(current).toBe('frontend');
      expect(events).toContain('session-created');
      expect(events).toContain('message-updated');
    });
  });

  describe('Error Recovery', () => {
    it('should continue operation after partial failures', async () => {
      const sessionId = 'test-session';
      
      // Simulate failure
      sessionManager.setState = async () => {
        throw new Error('Storage error');
      };
      
      // Should not crash
      await expect(
        sessionManager.setCurrentAgent(sessionId, 'frontend')
      ).rejects.toThrow('Storage error');
      
      // Restore and retry
      sessionManager = createSessionManager(opencodeClient, logger);
      await sessionManager.setCurrentAgent(sessionId, 'backend');
      
      const agent = await sessionManager.getCurrentAgent(sessionId);
      expect(agent).toBe('backend');
    });
  });
});