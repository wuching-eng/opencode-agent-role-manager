/**
 * 端到端测试 - 完整场景测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ConfigLoader } from '../../src/config-loader';
import { AgentRegistry } from '../../src/agent-registry';
import { SessionStore } from '../../src/session-store';
import { PromptInjector } from '../../src/prompt-injector';
import { SubAgentLauncher } from '../../src/subagent-launcher';
import { createEventHandlers } from '../../src/event-handlers';
import { createTools } from '../../src/tools';
import { createMockClient, createMockLogger, createMockFs } from '../mocks';
import * as fs from 'fs';
import { vi } from 'vitest';

// Mock fs
vi.mock('fs', () => createMockFs());

describe('End-to-End Tests', () => {
  let client: ReturnType<typeof createMockClient>;
  let logger: ReturnType<typeof createMockLogger>;
  let mockFs: ReturnType<typeof createMockFs>;

  beforeEach(() => {
    client = createMockClient();
    logger = createMockLogger();
    mockFs = vi.mocked(fs);
    mockFs._clearFiles();
    client._clearSessions();
  });

  // Helper function to initialize full system
  async function initializeSystem(configYaml: string) {
    mockFs._setFile('/test/agents.yaml', configYaml);

    const configLoader = new ConfigLoader('/test/agents.yaml', logger as any);
    const config = await configLoader.load();

    const agentRegistry = new AgentRegistry(logger as any);
    agentRegistry.initialize(config);

    const sessionStore = new SessionStore(client as any, logger as any);
    const promptInjector = new PromptInjector(logger as any);
    const subAgentLauncher = new SubAgentLauncher(
      client as any,
      agentRegistry,
      sessionStore,
      promptInjector,
      logger as any
    );

    const eventHandlers = createEventHandlers(
      config.plugin.default_agent,
      agentRegistry,
      sessionStore,
      promptInjector,
      subAgentLauncher,
      logger as any
    );

    const tools = createTools(
      client as any,
      subAgentLauncher,
      agentRegistry,
      sessionStore,
      logger as any
    );

    return {
      config,
      agentRegistry,
      sessionStore,
      eventHandlers,
      tools,
      configLoader
    };
  }

  describe('Scenario 1: Frontend Development Workflow', () => {
    it('should complete full frontend development workflow', async () => {
      const config = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是一个通用助手"
  
  frontend:
    name: "前端开发"
    system_prompt: "你是前端开发专家，擅长 React 和 TypeScript"
    skills:
      - react
      - typescript
    task_templates:
      create_component: |
        请实现以下 React 组件：
        
        组件名称：{component_name}
        功能：{description}
        
        要求：
        1. 使用 TypeScript
        2. 添加适当的类型定义
        3. 编写单元测试

plugin:
  default_agent: default
  subagent_auto_init: true
`;

      const system = await initializeSystem(config);

      // Step 1: Create session (user starts conversation)
      const sessionId = 'user-session-1';
      await system.eventHandlers.handleSessionCreated(
        { sessionId },
        {}
      );

      // Step 2: User switches to frontend agent
      const switchResult = await system.tools.switch_agent.execute(
        { agent: 'frontend', reason: 'Need to implement UI component' },
        { sessionId }
      );
      expect(switchResult.success).toBe(true);

      // Step 3: User sends message (should have frontend prompt injected)
      const messageOutput = {
        message: { content: '帮我创建一个登录表单组件' },
        context: []
      };
      await system.eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: '帮我创建一个登录表单组件' }
        },
        messageOutput
      );

      // Verify prompt was injected
      expect(messageOutput.context).toHaveLength(1);
      expect(messageOutput.context[0].content).toContain('前端开发专家');
      expect(messageOutput.context[0].content).toContain('React');
      expect(messageOutput.context[0].content).toContain('TypeScript');

      // Step 4: Frontend agent decides to spawn subagent for component creation
      const spawnResult = await system.tools.spawn_subagent.execute(
        {
          agent_role: 'frontend', // Same role, specific task
          task_type: 'create_component',
          task_params: {
            component_name: 'LoginForm',
            description: '用户登录表单，包含用户名和密码输入'
          }
        },
        { sessionId }
      );

      expect(spawnResult.success).toBe(true);
      const subagentId = spawnResult.subagent_id;

      // Verify subagent was created with task
      const subagent = client._getSession(subagentId);
      expect(subagent.parentId).toBe(sessionId);
      expect(subagent.messages).toHaveLength(1);
      expect(subagent.messages[0].content).toContain('LoginForm');
      expect(subagent.messages[0].content).toContain('TypeScript');

      // Verify subagent state
      const subagentState = await system.sessionStore.getState(subagentId);
      expect(subagentState?.current_agent).toBe('frontend');
      expect(subagentState?.inherited_from).toBe(sessionId);
      expect(subagentState?.task_injected).toBe(true);

      // Step 5: Clean up
      await system.eventHandlers.handleSessionDeleted({ sessionId }, {});
      const state = await system.sessionStore.getState(sessionId);
      expect(state).toBeUndefined();
    });
  });

  describe('Scenario 2: Multi-Agent Collaboration', () => {
    it('should support collaboration between multiple agents', async () => {
      const config = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"
  
  architect:
    name: "架构师"
    system_prompt: "你是系统架构师，负责设计整体架构"
    skills:
      - architecture
      - design
  
  frontend:
    name: "前端开发"
    system_prompt: "你是前端开发专家"
    skills:
      - react
      - ui
  
  backend:
    name: "后端开发"
    system_prompt: "你是后端开发专家"
    skills:
      - api
      - database

plugin:
  default_agent: default
`;

      const system = await initializeSystem(config);

      // Step 1: Architect creates initial design
      const architectSession = 'architect-session';
      await system.eventHandlers.handleSessionCreated(
        { sessionId: architectSession },
        {}
      );
      await system.tools.switch_agent.execute(
        { agent: 'architect' },
        { sessionId: architectSession }
      );

      // Step 2: Architect spawns frontend developer
      const frontendResult = await system.tools.spawn_subagent.execute(
        {
          agent_role: 'frontend',
          task_description: '设计用户界面原型'
        },
        { sessionId: architectSession }
      );
      expect(frontendResult.success).toBe(true);

      // Step 3: Architect spawns backend developer
      const backendResult = await system.tools.spawn_subagent.execute(
        {
          agent_role: 'backend',
          task_description: '设计 API 接口'
        },
        { sessionId: architectSession }
      );
      expect(backendResult.success).toBe(true);

      // Verify both subagents were created
      const frontendSubagent = client._getSession(frontendResult.subagent_id);
      const backendSubagent = client._getSession(backendResult.subagent_id);

      expect(frontendSubagent.parentId).toBe(architectSession);
      expect(backendSubagent.parentId).toBe(architectSession);

      // Verify different roles
      const frontendState = await system.sessionStore.getState(frontendResult.subagent_id);
      const backendState = await system.sessionStore.getState(backendResult.subagent_id);

      expect(frontendState?.current_agent).toBe('frontend');
      expect(backendState?.current_agent).toBe('backend');

      // Verify different tasks
      expect(frontendSubagent.messages[0].content).toContain('用户界面');
      expect(backendSubagent.messages[0].content).toContain('API 接口');
    });
  });

  describe('Scenario 3: Agent Switch via Message Command', () => {
    it('should handle agent switch command in message', async () => {
      const config = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"
  
  code-reviewer:
    name: "代码审查"
    system_prompt: "你是代码审查专家"
    skills:
      - review
      - quality

plugin:
  default_agent: default
`;

      const system = await initializeSystem(config);

      // Create session
      const sessionId = 'test-session';
      await system.eventHandlers.handleSessionCreated({ sessionId }, {});

      // User sends message with agent switch command
      const output = {
        message: { content: '@code-reviewer 请审查这段代码' },
        context: []
      };

      await system.eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: '@code-reviewer 请审查这段代码' }
        },
        output
      );

      // Verify agent was switched
      const currentAgent = await system.sessionStore.getAgent(sessionId);
      expect(currentAgent).toBe('code-reviewer');

      // Verify message was cleaned
      expect(output.message.content).toBe('请审查这段代码');

      // Verify prompt was injected with new agent
      expect(output.context).toHaveLength(1);
      expect(output.context[0].content).toContain('代码审查专家');

      // Verify history
      const history = await system.sessionStore.getHistory(sessionId);
      expect(history).toHaveLength(2); // default + code-reviewer
      expect(history[1].agent).toBe('code-reviewer');
      expect(history[1].reason).toBe('User command');
    });
  });

  describe('Scenario 4: Configuration Reload', () => {
    it('should support configuration reload', async () => {
      const initialConfig = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"

plugin:
  default_agent: default
`;

      const system = await initializeSystem(initialConfig);

      // Verify initial agents
      let agents = await system.tools.list_agents.execute({}, {});
      expect(agents.count).toBe(1);

      // Update configuration
      const updatedConfig = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"
  
  new-agent:
    name: "新角色"
    system_prompt: "你是新角色"

plugin:
  default_agent: default
`;
      mockFs._setFile('/test/agents.yaml', updatedConfig);

      // Reload configuration
      const newConfig = await system.configLoader.reload();
      system.agentRegistry.initialize(newConfig);

      // Verify new agent is available
      agents = await system.tools.list_agents.execute({}, {});
      expect(agents.count).toBe(2);
      expect(agents.agents.map((a: any) => a.id)).toContain('new-agent');

      // Can switch to new agent
      const sessionId = 'test-session';
      await system.eventHandlers.handleSessionCreated({ sessionId }, {});

      const switchResult = await system.tools.switch_agent.execute(
        { agent: 'new-agent' },
        { sessionId }
      );
      expect(switchResult.success).toBe(true);
    });
  });

  describe('Scenario 5: Error Handling and Recovery', () => {
    it('should handle various error scenarios gracefully', async () => {
      const config = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"

plugin:
  default_agent: default
`;

      const system = await initializeSystem(config);

      // Test 1: Switch to non-existent agent
      const sessionId = 'test-session';
      await system.eventHandlers.handleSessionCreated({ sessionId }, {});

      const invalidSwitch = await system.tools.switch_agent.execute(
        { agent: 'nonexistent' },
        { sessionId }
      );
      expect(invalidSwitch.success).toBe(false);
      expect(invalidSwitch.error).toContain('不存在');

      // Session should still have default agent
      const current = await system.sessionStore.getAgent(sessionId);
      expect(current).toBe('default');

      // Test 2: Invalid agent switch command
      const output = {
        message: { content: '@invalid-agent Do something' },
        context: []
      };
      await system.eventHandlers.handleMessageUpdated(
        {
          sessionId,
          message: { role: 'user', content: '@invalid-agent Do something' }
        },
        output
      );

      // Should log warning but continue
      expect(logger.warn).toHaveBeenCalled();
      expect(await system.sessionStore.getAgent(sessionId)).toBe('default');

      // Test 3: Spawn with invalid role
      const invalidSpawn = await system.tools.spawn_subagent.execute(
        {
          agent_role: 'nonexistent',
          task_description: 'Test'
        },
        { sessionId }
      );
      expect(invalidSpawn.success).toBe(false);
    });
  });

  describe('Scenario 6: Complex Task Template', () => {
    it('should render complex task templates with multiple variables', async () => {
      const config = `
agents:
  default:
    name: "通用助手"
    system_prompt: "你是通用助手"
  
  fullstack:
    name: "全栈开发"
    system_prompt: "你是全栈开发专家"
    task_templates:
      implement_feature: |
        功能名称：{feature_name}
        功能描述：{description}
        优先级：{priority}
        截止日期：{deadline}
        
        技术要求：
        {tech_requirements}
        
        验收标准：
        {acceptance_criteria}

plugin:
  default_agent: default
`;

      const system = await initializeSystem(config);

      const parentId = 'parent-session';
      await system.sessionStore.setAgent(parentId, 'default');

      const result = await system.tools.spawn_subagent.execute(
        {
          agent_role: 'fullstack',
          task_type: 'implement_feature',
          task_params: {
            feature_name: '用户认证系统',
            description: '实现完整的用户注册、登录、密码重置功能',
            priority: '高',
            deadline: '2026-05-01',
            tech_requirements: '- 前端：React + TypeScript\n- 后端：Node.js + Express\n- 数据库：PostgreSQL',
            acceptance_criteria: '- 用户可以注册新账号\n- 用户可以登录\n- 用户可以重置密码'
          }
        },
        { sessionId: parentId }
      );

      expect(result.success).toBe(true);

      const subagent = client._getSession(result.subagent_id);
      const taskContent = subagent.messages[0].content;

      expect(taskContent).toContain('用户认证系统');
      expect(taskContent).toContain('React + TypeScript');
      expect(taskContent).toContain('PostgreSQL');
      expect(taskContent).toContain('高');
      expect(taskContent).toContain('2026-05-01');
    });
  });
});