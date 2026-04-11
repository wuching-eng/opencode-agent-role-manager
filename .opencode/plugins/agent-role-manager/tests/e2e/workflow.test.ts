/**
 * 工作流端到端测试
 * 测试完整的业务流程：架构师 -> 开发 -> 测试 -> 迭代
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createOpenCodeClient } from '../../src/core/opencode-client';
import { createSessionManager } from '../../src/core/session-manager';
import { createEventBus } from '../../src/core/event-bus';
import { createAgentRegistry } from '../../src/agents/agent-registry';
import { createToolRegistry } from '../../src/tools/tool-registry';
import { createPromptInjector } from '../../src/prompts/prompt-injector';
import {
  SpawnSubAgentTool,
  SwitchAgentTool,
  GetCurrentAgentTool,
  ListAgentsTool
} from '../../src/tools';
import { createMockClient, createMockLogger } from '../mocks';

// 工作流配置
const workflowConfig = {
  agents: {
    architect: {
      id: 'architect',
      name: '架构师',
      system_prompt: '你是系统架构师，负责设计整体架构',
      skills: ['architecture', 'design']
    },
    frontend: {
      id: 'frontend',
      name: '前端开发',
      system_prompt: '你是前端开发专家',
      skills: ['react', 'vue', 'css'],
      task_templates: {
        implement_page: '实现页面：{page_name}，功能：{features}'
      }
    },
    backend: {
      id: 'backend',
      name: '后端开发',
      system_prompt: '你是后端开发专家',
      skills: ['python', 'api', 'database'],
      task_templates: {
        implement_api: '实现 API：{endpoint}，方法：{method}'
      }
    },
    tester: {
      id: 'tester',
      name: '测试专家',
      system_prompt: '你是测试专家，负责质量保证',
      skills: ['testing', 'automation'],
      task_templates: {
        test_feature: '测试功能：{feature_name}，验收标准：{criteria}'
      }
    }
  },
  plugin: {
    default_agent: 'architect',
    subagent_auto_init: true
  }
};

describe('E2E Workflow Tests', () => {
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
    
    opencodeClient = createOpenCodeClient(mockClient, logger);
    sessionManager = createSessionManager(opencodeClient, logger);
    eventBus = createEventBus(logger);
    agentRegistry = createAgentRegistry(logger);
    agentRegistry.initialize(workflowConfig);
    toolRegistry = createToolRegistry(logger);
    promptInjector = createPromptInjector(logger);
    
    // Register tools
    toolRegistry.registerMany([
      new SpawnSubAgentTool(sessionManager, agentRegistry, promptInjector, mockClient, logger),
      new SwitchAgentTool(sessionManager, agentRegistry, logger),
      new GetCurrentAgentTool(sessionManager, agentRegistry, logger),
      new ListAgentsTool(agentRegistry, logger)
    ]);
    
    // Register event handlers
    eventBus.on('session:created', async (input) => {
      const sessionId = input.sessionId || input.id;
      const parentId = input.parentSessionId;
      
      if (parentId) {
        // SubAgent: inherit or use specified role
        const metadata = input.metadata?.agentRoleConfig;
        const targetAgent = metadata?.target_agent || await sessionManager.getCurrentAgent(parentId);
        if (targetAgent) {
          await sessionManager.setCurrentAgent(sessionId, targetAgent, 'SubAgent creation');
          await sessionManager.setInheritedFrom(sessionId, parentId);
        }
      } else {
        // Main session: use default
        await sessionManager.setCurrentAgent(sessionId, workflowConfig.plugin.default_agent, 'Session initialization');
      }
    });
    
    eventBus.on('message:updated', async (input, output) => {
      const sessionId = input.sessionId;
      const message = input.message;
      
      if (message?.role !== 'user') return;
      
      // Handle agent switch
      const switchMatch = promptInjector.extractAgentSwitch(message.content);
      if (switchMatch && agentRegistry.has(switchMatch.agent)) {
        await sessionManager.setCurrentAgent(sessionId, switchMatch.agent, 'User command');
        if (output.message) {
          output.message.content = switchMatch.cleanedContent;
        }
      }
      
      // Inject prompt
      const currentAgent = await sessionManager.getCurrentAgent(sessionId);
      if (currentAgent && output.context) {
        const agent = agentRegistry.get(currentAgent);
        if (agent) {
          output.context = promptInjector.inject(output.context, agent);
        }
      }
    });
  });

  describe('Scenario 1: Static Website Development', () => {
    it('should complete full development workflow', async () => {
      const workflowLog: string[] = [];
      
      // Phase 1: Architect creates project and assigns tasks
      workflowLog.push('PHASE 1: Architect planning');
      const architectSession = await mockClient.session.create({
        body: { title: 'Project: Static Website' }
      });
      
      await eventBus.emit('session:created', { 
        sessionId: architectSession.data.id 
      }, {});
      
      const architect = await sessionManager.getCurrentAgent(architectSession.data.id);
      expect(architect).toBe('architect');
      workflowLog.push(`✓ Architect session created: ${architectSession.data.id}`);
      
      // Phase 2: Start frontend development (parallel)
      workflowLog.push('PHASE 2: Frontend development (parallel)');
      const frontendTool = toolRegistry.get('spawn_subagent') as SpawnSubAgentTool;
      const frontendResult = await frontendTool.execute(
        {
          agent_role: 'frontend',
          task_description: 'Develop static website frontend:\n1. Homepage with hero section\n2. About page\n3. Products page\n4. Contact page\n5. Responsive design\n6. CSS animations',
          task_params: { pages: 'homepage,about,products,contact' }
        },
        { sessionId: architectSession.data.id }
      );
      
      expect(frontendResult).toContain('SubAgent 已启动');
      workflowLog.push('✓ Frontend development started');
      
      // Phase 3: Start backend development (parallel)
      workflowLog.push('PHASE 3: Backend development (parallel)');
      const backendTool = toolRegistry.get('spawn_subagent') as SpawnSubAgentTool;
      const backendResult = await backendTool.execute(
        {
          agent_role: 'backend',
          task_description: 'Develop backend services:\n1. Contact form API\n2. Static file server\n3. SEO configuration\n4. Deployment scripts',
          task_params: { endpoints: '/api/contact' }
        },
        { sessionId: architectSession.data.id }
      );
      
      expect(backendResult).toContain('SubAgent 已启动');
      workflowLog.push('✓ Backend development started');
      
      // Phase 4: Testing
      workflowLog.push('PHASE 4: Testing phase');
      const testTool = toolRegistry.get('spawn_subagent') as SpawnSubAgentTool;
      const testResult = await testTool.execute(
        {
          agent_role: 'tester',
          task_description: 'Execute comprehensive testing:\n1. Cross-browser testing (Chrome/Firefox/Safari)\n2. Mobile responsiveness\n3. Performance testing (< 3s load time)\n4. API functionality tests',
          task_params: { browsers: ['Chrome', 'Firefox', 'Safari'] }
        },
        { sessionId: architectSession.data.id }
      );
      
      expect(testResult).toContain('SubAgent 已启动');
      workflowLog.push('✓ Testing started');
      
      // Verify workflow
      expect(workflowLog).toHaveLength(5);
      console.log('Workflow completed:', workflowLog);
    });

    it('should handle iteration when tests fail', async () => {
      // Setup: Create main session
      const mainSession = await mockClient.session.create({
        body: { title: 'Iterative Project' }
      });
      
      await eventBus.emit('session:created', { 
        sessionId: mainSession.data.id 
      }, {});
      
      // Iteration 1: Development
      const frontendTool = toolRegistry.get('spawn_subagent') as SpawnSubAgentTool;
      await frontendTool.execute(
        { agent_role: 'frontend', task_description: 'Initial implementation' },
        { sessionId: mainSession.data.id }
      );
      
      // Iteration 2: Test fails, fix required
      const switchTool = toolRegistry.get('switch_agent') as SwitchAgentTool;
      const switchResult = await switchTool.execute(
        { agent: 'frontend', reason: 'Fix Safari compatibility issue' },
        { sessionId: mainSession.data.id }
      );
      
      expect(switchResult).toContain('已切换到');
      
      const currentAgent = await sessionManager.getCurrentAgent(mainSession.data.id);
      expect(currentAgent).toBe('frontend');
      
      // Verify history shows iteration
      const history = await sessionManager.getAgentHistory(mainSession.data.id);
      expect(history.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Scenario 2: Multi-Agent Collaboration', () => {
    it('should coordinate multiple agents on same project', async () => {
      const projectSession = await mockClient.session.create({
        body: { title: 'Collaborative Project' }
      });
      
      await eventBus.emit('session:created', { 
        sessionId: projectSession.data.id 
      }, {});
      
      // List available agents
      const listTool = toolRegistry.get('list_agents') as ListAgentsTool;
      const agentList = await listTool.execute({}, {});
      
      expect(agentList).toContain('架构师');
      expect(agentList).toContain('前端开发');
      expect(agentList).toContain('后端开发');
      expect(agentList).toContain('测试专家');
      
      // Switch between agents
      const switchTool = toolRegistry.get('switch_agent') as SwitchAgentTool;
      
      await switchTool.execute({ agent: 'frontend' }, { sessionId: projectSession.data.id });
      let current = await sessionManager.getCurrentAgent(projectSession.data.id);
      expect(current).toBe('frontend');
      
      await switchTool.execute({ agent: 'backend' }, { sessionId: projectSession.data.id });
      current = await sessionManager.getCurrentAgent(projectSession.data.id);
      expect(current).toBe('backend');
      
      await switchTool.execute({ agent: 'tester' }, { sessionId: projectSession.data.id });
      current = await sessionManager.getCurrentAgent(projectSession.data.id);
      expect(current).toBe('tester');
      
      // Verify history
      const history = await sessionManager.getAgentHistory(projectSession.data.id);
      expect(history).toHaveLength(4); // architect + 3 switches
    });
  });

  describe('Scenario 3: Error Handling and Recovery', () => {
    it('should recover from agent errors gracefully', async () => {
      const sessionId = 'error-test';
      
      // Try to switch to non-existent agent
      const switchTool = toolRegistry.get('switch_agent') as SwitchAgentTool;
      const result = await switchTool.execute(
        { agent: 'nonexistent' },
        { sessionId }
      );
      
      expect(result).toContain('不存在');
      
      // Should still work with valid agent
      const validResult = await switchTool.execute(
        { agent: 'frontend' },
        { sessionId }
      );
      
      expect(validResult).toContain('已切换到');
    });

    it('should handle concurrent subagent creation', async () => {
      const parentSession = await mockClient.session.create({
        body: { title: 'Concurrent Project' }
      });
      
      await eventBus.emit('session:created', { 
        sessionId: parentSession.data.id 
      }, {});
      
      const spawnTool = toolRegistry.get('spawn_subagent') as SpawnSubAgentTool;
      
      // Create multiple subagents concurrently
      const results = await Promise.all([
        spawnTool.execute({ agent_role: 'frontend', task_description: 'Task 1' }, { sessionId: parentSession.data.id }),
        spawnTool.execute({ agent_role: 'backend', task_description: 'Task 2' }, { sessionId: parentSession.data.id }),
        spawnTool.execute({ agent_role: 'tester', task_description: 'Task 3' }, { sessionId: parentSession.data.id })
      ]);
      
      results.forEach(result => {
        expect(result).toContain('SubAgent 已启动');
      });
    });
  });

  describe('Scenario 4: Complex Task Templates', () => {
    it('should render and use task templates correctly', async () => {
      const session = await mockClient.session.create({
        body: { title: 'Template Test' }
      });
      
      // Test frontend template
      const template = workflowConfig.agents.frontend.task_templates.implement_page;
      const rendered = promptInjector.renderTemplate(template, {
        page_name: 'Dashboard',
        features: 'charts, tables, filters'
      });
      
      expect(rendered).toContain('Dashboard');
      expect(rendered).toContain('charts, tables, filters');
      
      // Test backend template
      const apiTemplate = workflowConfig.agents.backend.task_templates.implement_api;
      const apiRendered = promptInjector.renderTemplate(apiTemplate, {
        endpoint: '/api/users',
        method: 'GET'
      });
      
      expect(apiRendered).toContain('/api/users');
      expect(apiRendered).toContain('GET');
    });
  });
});