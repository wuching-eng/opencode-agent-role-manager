/**
 * Tools 层单元测试（重构后版本）
 * 测试新架构的工具实现
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  SpawnSubAgentTool, 
  SwitchAgentTool, 
  GetCurrentAgentTool, 
  ListAgentsTool,
  ListModelsTool
} from '../../src/tools';
import { createAgentRegistry } from '../../src/agents/agent-registry';
import { createSessionManager } from '../../src/core/session-manager';
import { createPromptInjector } from '../../src/prompts/prompt-injector';
import { createOpenCodeClient } from '../../src/core/opencode-client';
import { createMockClient, createMockLogger } from '../mocks';

// Mock 配置数据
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

describe('Tools Layer (Refactored)', () => {
  let mockClient: any;
  let opencodeClient: any;
  let logger: any;
  let agentRegistry: any;
  let sessionManager: any;
  let promptInjector: any;

  beforeEach(() => {
    mockClient = createMockClient();
    logger = createMockLogger();
    opencodeClient = createOpenCodeClient(mockClient, logger);
    
    agentRegistry = createAgentRegistry(logger);
    agentRegistry.initialize(mockConfig);
    
    sessionManager = createSessionManager(opencodeClient, logger);
    promptInjector = createPromptInjector(logger);
  });

  describe('ListAgentsTool', () => {
    it('should list all available agents', async () => {
      const tool = new ListAgentsTool(agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('default');
      expect(result).toContain('frontend');
      expect(result).toContain('backend');
      expect(result).toContain('3 个');
    });

    it('should show skill counts for each agent', async () => {
      const tool = new ListAgentsTool(agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('1 技能'); // default
      expect(result).toContain('2 技能'); // frontend, backend
    });

    it('should indicate agents with templates', async () => {
      const tool = new ListAgentsTool(agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('有模板'); // frontend has templates
    });

    it('should handle empty registry', async () => {
      const emptyRegistry = createAgentRegistry(logger);
      emptyRegistry.initialize({ agents: {}, plugin: { default_agent: '' } });
      
      const tool = new ListAgentsTool(emptyRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('暂无');
    });
  });

  describe('GetCurrentAgentTool', () => {
    it('should return current agent with details', async () => {
      await sessionManager.setCurrentAgent('test-session', 'frontend');
      
      const tool = new GetCurrentAgentTool(sessionManager, agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test-session' });

      expect(result).toContain('前端开发');
      expect(result).toContain('react');
      expect(result).toContain('typescript');
    });

    it('should handle session with no agent', async () => {
      const tool = new GetCurrentAgentTool(sessionManager, agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'empty-session' });

      expect(result).toContain('没有设置 Agent');
    });

    it('should handle errors gracefully', async () => {
      sessionManager.getCurrentAgent = vi.fn().mockRejectedValue(new Error('DB error'));
      
      const tool = new GetCurrentAgentTool(sessionManager, agentRegistry, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('获取失败');
    });
  });

  describe('SwitchAgentTool', () => {
    it('should switch to valid agent', async () => {
      const tool = new SwitchAgentTool(sessionManager, agentRegistry, logger);
      const result = await tool.execute(
        { agent: 'frontend' },
        { sessionId: 'test-session' }
      );

      expect(result).toContain('已切换到');
      expect(result).toContain('前端开发');
      
      const current = await sessionManager.getCurrentAgent('test-session');
      expect(current).toBe('frontend');
    });

    it('should reject non-existent agent', async () => {
      const tool = new SwitchAgentTool(sessionManager, agentRegistry, logger);
      const result = await tool.execute(
        { agent: 'nonexistent' },
        { sessionId: 'test-session' }
      );

      expect(result).toContain('不存在');
      expect(result).toContain('default');
      expect(result).toContain('frontend');
      expect(result).toContain('backend');
    });

    it('should validate required parameters', async () => {
      const tool = new SwitchAgentTool(sessionManager, agentRegistry, logger);
      
      await expect(
        tool.execute({}, { sessionId: 'test' })
      ).rejects.toThrow();
    });

    it('should handle reason parameter', async () => {
      const tool = new SwitchAgentTool(sessionManager, agentRegistry, logger);
      await tool.execute(
        { agent: 'backend', reason: 'Need API work' },
        { sessionId: 'test-session' }
      );

      const history = await sessionManager.getAgentHistory('test-session');
      expect(history[0].reason).toBe('Need API work');
    });
  });

  describe('SpawnSubAgentTool', () => {
    let tool: SpawnSubAgentTool;

    beforeEach(() => {
      tool = new SpawnSubAgentTool(
        sessionManager,
        agentRegistry,
        promptInjector,
        mockClient,
        logger
      );
    });

    it('should spawn subagent with description', async () => {
      const result = await tool.execute(
        {
          agent_role: 'frontend',
          task_description: 'Create login page with validation'
        },
        { sessionId: 'parent-session' }
      );

      expect(result).toContain('SubAgent 已启动');
      expect(mockClient.session.create).toHaveBeenCalled();
    });

    it('should use task template when provided', async () => {
      await tool.execute(
        {
          agent_role: 'frontend',
          task_type: 'create_component',
          task_params: { name: 'Button' }
        },
        { sessionId: 'parent-session' }
      );

      expect(mockClient.session.prompt).toHaveBeenCalled();
      const promptCall = mockClient.session.prompt.mock.calls[0];
      expect(promptCall[0].body.parts[0].text).toContain('Button');
    });

    it('should inherit parent agent when not specified', async () => {
      await sessionManager.setCurrentAgent('parent-session', 'backend');
      
      await tool.execute(
        { agent_role: '' },
        { sessionId: 'parent-session' }
      );

      // Should inherit backend from parent
      const createCall = mockClient.session.create.mock.calls[0];
      expect(createCall[0].body.metadata.agentRoleConfig.target_agent).toBe('backend');
    });

    it('should handle non-existent agent gracefully', async () => {
      const result = await tool.execute(
        { agent_role: 'nonexistent' },
        { sessionId: 'test' }
      );

      expect(result).toContain('错误');
      expect(result).toContain('找不到 Agent');
    });

    it('should validate required agent_role', async () => {
      await expect(
        tool.execute({}, { sessionId: 'test' })
      ).rejects.toThrow();
    });
  });

  describe('Tool Context Handling', () => {
    it('should handle different sessionId formats', async () => {
      const tool = new GetCurrentAgentTool(sessionManager, agentRegistry, logger);
      await sessionManager.setCurrentAgent('test-123', 'frontend');

      // Test with sessionId
      const result1 = await tool.execute({}, { sessionId: 'test-123' });
      expect(result1).toContain('前端开发');

      // Test with sessionID (different case)
      const result2 = await tool.execute({}, { sessionID: 'test-123' });
      expect(result2).toContain('前端开发');
    });
  });

  describe('ListModelsTool', () => {
    it('should list all models from providers', async () => {
      const mockClientWithModels = {
        config: {
          providers: vi.fn().mockResolvedValue({
            data: {
              providers: [
                {
                  id: 'anthropic',
                  name: 'Anthropic',
                  models: {
                    'claude-3-5-sonnet': {
                      name: 'Claude 3.5 Sonnet',
                      capabilities: { toolcall: true, reasoning: true, attachment: false, input: { image: true }, output: { text: true } },
                      status: 'active',
                      cost: { input: 3, output: 15 },
                      limit: { context: 200000, output: 8192 }
                    },
                    'claude-3-opus': {
                      name: 'Claude 3 Opus',
                      capabilities: { toolcall: true, reasoning: true, attachment: false, input: { image: true }, output: { text: true } },
                      status: 'active',
                      cost: { input: 15, output: 75 },
                      limit: { context: 200000, output: 4096 }
                    }
                  }
                },
                {
                  id: 'openai',
                  name: 'OpenAI',
                  models: {
                    'gpt-4o': {
                      name: 'GPT-4o',
                      capabilities: { toolcall: true, reasoning: false, attachment: false, input: { image: true }, output: { text: true } },
                      status: 'beta',
                      cost: { input: 5, output: 15 },
                      limit: { context: 128000, output: 4096 }
                    }
                  }
                }
              ]
            }
          })
        }
      };

      const tool = new ListModelsTool(mockClientWithModels, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('Claude 3.5 Sonnet');
      expect(result).toContain('GPT-4o');
      expect(result).toContain('anthropic');
      expect(result).toContain('openai');
      expect(result).toContain('共 3 个');
    });

    it('should filter by provider', async () => {
      const mockClientWithModels = {
        config: {
          providers: vi.fn().mockResolvedValue({
            data: {
              providers: [
                {
                  id: 'anthropic',
                  name: 'Anthropic',
                  models: {
                    'claude-3-5-sonnet': {
                      name: 'Claude 3.5 Sonnet',
                      capabilities: { toolcall: true, reasoning: true, attachment: false, input: { image: true }, output: { text: true } },
                      status: 'active'
                    }
                  }
                },
                {
                  id: 'openai',
                  name: 'OpenAI',
                  models: {
                    'gpt-4o': {
                      name: 'GPT-4o',
                      capabilities: { toolcall: true, reasoning: false, attachment: false, input: { image: true }, output: { text: true } },
                      status: 'beta'
                    }
                  }
                }
              ]
            }
          })
        }
      };

      const tool = new ListModelsTool(mockClientWithModels, logger);
      const result = await tool.execute({ provider: 'anthropic' }, { sessionId: 'test' });

      expect(result).toContain('Claude 3.5 Sonnet');
      expect(result).not.toContain('GPT-4o');
      expect(result).toContain('过滤: anthropic');
    });

    it('should show verbose metadata when requested', async () => {
      const mockClientWithModels = {
        config: {
          providers: vi.fn().mockResolvedValue({
            data: {
              providers: [
                {
                  id: 'anthropic',
                  name: 'Anthropic',
                  models: {
                    'claude-3-5-sonnet': {
                      name: 'Claude 3.5 Sonnet',
                      capabilities: { toolcall: true, reasoning: false, attachment: false, input: { text: true }, output: { text: true } },
                      status: 'active',
                      cost: { input: 3, output: 15 },
                      limit: { context: 200000, output: 8192 }
                    }
                  }
                }
              ]
            }
          })
        }
      };

      const tool = new ListModelsTool(mockClientWithModels, logger);
      const result = await tool.execute({ verbose: true }, { sessionId: 'test' });

      expect(result).toContain('$3/1K in');
      expect(result).toContain('$15/1K out');
      expect(result).toContain('200,000 tokens');
      expect(result).toContain('8,192 tokens');
    });

    it('should handle empty providers gracefully', async () => {
      const mockClientWithModels = {
        config: {
          providers: vi.fn().mockResolvedValue({
            data: { providers: [] }
          })
        }
      };

      const tool = new ListModelsTool(mockClientWithModels, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('没有配置任何模型提供商');
    });

    it('should handle unsupported client gracefully', async () => {
      const tool = new ListModelsTool({}, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('不支持');
    });

    it('should handle API errors gracefully', async () => {
      const mockClientWithModels = {
        config: {
          providers: vi.fn().mockRejectedValue(new Error('Network error'))
        }
      };

      const tool = new ListModelsTool(mockClientWithModels, logger);
      const result = await tool.execute({}, { sessionId: 'test' });

      expect(result).toContain('获取模型列表失败');
      expect(result).toContain('Network error');
    });
  });
});