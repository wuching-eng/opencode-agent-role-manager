/**
 * Agent Role Manager Plugin
 * 重构版本 - 保留诊断功能的分层架构
 */

import { join } from 'path';
import { existsSync, readFileSync } from 'fs';

// Core 层
import { createOpenCodeClient } from './src/core/opencode-client';
import { createSessionManager } from './src/core/session-manager';
import { createEventBus } from './src/core/event-bus';
import { createSessionMonitor } from './src/core/session-monitor';

// Agents 层
import { createAgentRegistry } from './src/agent-registry';

// Tools 层
import { 
  createToolRegistry, 
  SpawnSubAgentTool, 
  SwitchAgentTool, 
  GetCurrentAgentTool, 
  ListAgentsTool,
  AgentRoleDiagnosticTool,
  ListModelsTool,
  PreprocessNovelTool
} from './src/tools';

// Workflow Tools
import { ListWorkflowsTool } from './src/tools/implementations/list-workflows.tool';
import { RunWorkflowTool } from './src/tools/implementations/run-workflow.tool';
import { PauseWorkflowTool } from './src/tools/implementations/pause-workflow.tool';
import { ResumeWorkflowTool } from './src/tools/implementations/resume-workflow.tool';
import { GetWorkflowStatusTool } from './src/tools/implementations/get-workflow-status.tool';
import { VisualizeWorkflowTool } from './src/tools/implementations/visualize-workflow.tool';
import { InterruptAgentTool } from './src/tools/implementations/interrupt-agent.tool';
import { ResumeAgentTool } from './src/tools/implementations/resume-agent.tool';
import { ListActiveSessionsTool } from './src/tools/implementations/list-active-sessions.tool';

// Prompts 层
import { createPromptInjector } from './src/prompts/prompt-injector';

// Utils
import { createLogger } from './src/logger';

// UI Layer
import { CompositeProgressReporter, TUIProgressReporter, LogProgressReporter } from './src/ui';

// Workflow Layer
import {
  createWorkflowLoader,
  createWorkflowPersistence,
  createWorkflowVisualizer,
  createAgentOrchestrator,
  createWorkflowExecutor,
  WorkflowEngine
} from './src/workflow';

export const AgentRolePlugin = async (ctx: any) => {
  const { project, client, $, directory, worktree } = ctx;

  // ═══════════════════════════════════════════════════════════
  // 诊断信息输出（保留）
  // ═══════════════════════════════════════════════════════════
  console.log('════════════════════════════════════════════════════════════');
  console.log('Agent Role Manager Plugin v2.0 - Refactored Architecture');
  console.log('════════════════════════════════════════════════════════════');
  console.log();
  
  console.log('1. Checking OpenCode Context...');
  console.log('   Directory:', directory);
  console.log('   Worktree:', worktree);
  console.log('   Has client:', !!client);
  console.log('   Has project:', !!project);
  console.log('   ✓ Context check complete');
  console.log();

  // 2. 检查配置文件
  console.log('2. Checking Configuration...');
  const configPath = join(directory, '.opencode', 'config', 'agents.json');
  let config: any;
  
  if (existsSync(configPath)) {
    console.log('   Config file exists:', configPath);
    try {
      config = JSON.parse(readFileSync(configPath, 'utf-8'));
      console.log('   ✓ Configuration loaded');
      console.log('   Default agent:', config.plugin?.default_agent);
      console.log('   Total agents:', Object.keys(config.agents || {}).length);
    } catch (error) {
      console.log('   ✗ Error loading config:', (error as Error).message);
      config = getDefaultConfig();
    }
  } else {
    console.log('   ⚠ Config file not found at:', configPath);
    console.log('   Will use default configuration');
    config = getDefaultConfig();
  }
  console.log();

  // 3. 测试客户端方法
  console.log('3. Testing OpenCode Client...');
  console.log('   ✓ client.session.get available:', !!client?.session?.get);
  console.log('   ✓ client.session.create available:', !!client?.session?.create);
  console.log('   ✓ client.session.update available:', !!client?.session?.update);
  console.log('   ✓ client.app.log available:', !!client?.app?.log);
  console.log();

  // ═══════════════════════════════════════════════════════════
  // 创建核心组件
  // ═══════════════════════════════════════════════════════════
  const logger = createLogger('AgentRolePlugin', async (entry) => {
    console.log(`[${entry.level.toUpperCase()}] [${entry.module}] ${entry.message}`);
    try {
      if (client?.app?.log) {
        await client.app.log({
          body: {
            service: 'agent-role-manager',
            level: entry.level,
            message: `[${entry.module}] ${entry.message}`,
            extra: entry.data
          }
        });
      }
    } catch (e) {
      // 忽略
    }
  });

  logger.info('Initializing Plugin v2.0 with Refactored Architecture');

  // 4. 初始化分层组件
  console.log('4. Initializing Layered Architecture...');
  
  // Core 层
  const opencodeClient = createOpenCodeClient(client, logger);
  const sessionManager = createSessionManager(opencodeClient, logger);
  const eventBus = createEventBus(logger);
  const sessionMonitor = createSessionMonitor(logger);
  
  // Prompts 层
  const promptInjector = createPromptInjector(logger);
  
  // Agents 层
  const agentRegistry = createAgentRegistry(logger);
  agentRegistry.initialize(config);
  console.log('   ✓ Agent registry initialized');
  console.log('   Registered agents:', agentRegistry.size());
  
  // Workflow 层
  console.log('4b. Initializing Workflow Layer...');
  const workflowLoader = createWorkflowLoader(logger, join(directory, '.opencode', 'workflows'));
  const workflowPersistence = createWorkflowPersistence(logger, join(directory, '.opencode', 'workflow-state'));
  const workflowVisualizer = createWorkflowVisualizer();
  const workflowEngine = new WorkflowEngine(logger);
  
  // UI 层 - 进度报告器
  const hasTui = !!(client?.tui?.showToast);
  console.log('   TUI showToast available:', hasTui);
  
  const reporters: any[] = [];
  
  // 日志 reporter 始终启用
  const logReporter = new LogProgressReporter(logger, client);
  reporters.push(logReporter);
  
  // TUI reporter 仅在可用时启用
  if (hasTui) {
    const tuiReporter = new TUIProgressReporter(client);
    reporters.push(tuiReporter);
    console.log('   ✓ TUI Progress Reporter registered');
  } else {
    console.log('   ⚠ TUI unavailable, using Log reporter only');
  }
  
  const progressReporter = new CompositeProgressReporter(reporters);
  console.log('   ✓ UI Progress Reporter initialized');
  
  const agentOrchestrator = createAgentOrchestrator(client, logger, agentRegistry, progressReporter);
  const workflowExecutor = createWorkflowExecutor(workflowEngine, workflowPersistence, agentOrchestrator, logger, progressReporter);
  console.log('   ✓ Workflow layer initialized');
  console.log('   Components: WorkflowEngine, WorkflowLoader, WorkflowPersistence, WorkflowVisualizer, AgentOrchestrator, WorkflowExecutor');
  console.log();

  // Tools 层
  const toolRegistry = createToolRegistry(logger);
  toolRegistry.registerMany([
    // Original tools
    new SpawnSubAgentTool(sessionManager, agentRegistry, promptInjector, client, logger),
    new SwitchAgentTool(sessionManager, agentRegistry, logger),
    new GetCurrentAgentTool(sessionManager, agentRegistry, logger),
    new ListAgentsTool(agentRegistry, logger),
    new AgentRoleDiagnosticTool(agentRegistry, logger),
    new ListModelsTool(client, logger),
    new PreprocessNovelTool(logger),
    // Workflow tools
    new ListWorkflowsTool(workflowLoader, logger),
    new RunWorkflowTool(workflowLoader, workflowEngine, agentOrchestrator, workflowPersistence, workflowExecutor, new PreprocessNovelTool(logger), logger),
    new PauseWorkflowTool(workflowPersistence, logger),
    new ResumeWorkflowTool(workflowPersistence, logger),
    new GetWorkflowStatusTool(workflowPersistence, logger),
    new VisualizeWorkflowTool(workflowLoader, workflowVisualizer, logger),
    new InterruptAgentTool(agentOrchestrator, logger),
    new ResumeAgentTool(agentOrchestrator, logger),
    new ListActiveSessionsTool(sessionMonitor, agentOrchestrator, logger)
  ]);
  
  console.log('   ✓ Tools registered');
  console.log('   Total tools:', toolRegistry.size(), '(7 original + 9 workflow)');
  console.log();

  // 5. 注册事件处理器
  console.log('5. Registering Event Handlers...');
  
  eventBus.on('session:created', async (input, output) => {
    console.log('[DIAGNOSTIC] session:created triggered');
    const sessionId = input.sessionId || input.id;
    const parentSessionId = input.parentSessionId;

    sessionMonitor.recordSessionCreated(sessionId, { parentSessionId, metadata: input.metadata });

    if (parentSessionId) {
      const metadata = input.metadata?.agentRoleConfig;
      if (metadata) {
        const targetAgentId = metadata.target_agent || await sessionManager.getCurrentAgent(parentSessionId);
        await sessionManager.setCurrentAgent(sessionId, targetAgentId, 'SubAgent creation');
        await sessionManager.setInheritedFrom(sessionId, parentSessionId);
      }
    } else {
      await sessionManager.setCurrentAgent(sessionId, config.plugin.default_agent, 'Session initialization');
    }
  });

  eventBus.on('message:updated', async (input, output) => {
    console.log('[DIAGNOSTIC] message:updated triggered');
    const sessionId = input.sessionId || input.properties?.sessionID;
    const message = input.message || {};

    if (message.content) {
      sessionMonitor.recordMessage(sessionId, message.role || 'user', message.content);
    }

    // Fallback: if this is a completed assistant response for a pending workflow agent, resolve it
    const isMessageFinished = message.finish || message.completedAt || (message.parts || []).some((p: any) => p.type === 'step-finish');
    if (sessionId && agentOrchestrator.hasPendingAgent(sessionId) && message.role === 'assistant' && isMessageFinished) {
      try {
        const messages = await opencodeClient.getMessages(sessionId, 10);
        const summary = agentOrchestrator.extractSummaryFromMessages(messages);
        agentOrchestrator.resolveCompletion(sessionId, { summary, messages });
      } catch (error) {
        logger.error('Failed to process message completion', { sessionId, error: (error as Error).message });
        agentOrchestrator.resolveCompletion(sessionId, { summary: message.content?.substring(0, 500) || '' });
      }
    }

    if (message.role !== 'user') return;

    // 检查 Agent 切换指令
    const switchMatch = promptInjector.extractAgentSwitch(message.content);
    if (switchMatch && agentRegistry.has(switchMatch.agent)) {
      await sessionManager.setCurrentAgent(sessionId, switchMatch.agent, 'User command');
      if (output.message) {
        output.message.content = switchMatch.cleanedContent;
      }
    }

    // 注入系统提示词
    const currentAgentId = await sessionManager.getCurrentAgent(sessionId);
    if (currentAgentId && output.context) {
      const agent = agentRegistry.get(currentAgentId);
      if (agent) {
        output.context = promptInjector.inject(output.context, agent);
      }
    }
  });

  eventBus.on('session:deleted', async (input, output) => {
    console.log('[DIAGNOSTIC] session:deleted triggered');
    const sessionId = input.sessionId || input.id;
    sessionMonitor.recordSessionDeleted(sessionId);
    await sessionManager.clearState(sessionId);
  });

  eventBus.on('session.idle', async (input, output) => {
    const sessionId = input.properties?.sessionID || input.sessionID || input.sessionId || input.id;
    if (!sessionId || !agentOrchestrator.hasPendingAgent(sessionId)) return;

    try {
      const messages = await opencodeClient.getMessages(sessionId, 10);
      const summary = agentOrchestrator.extractSummaryFromMessages(messages);
      agentOrchestrator.resolveCompletion(sessionId, { summary, messages });
    } catch (error) {
      logger.error('Failed to process session idle', { sessionId, error: (error as Error).message });
      agentOrchestrator.resolveCompletion(sessionId, { summary: 'Failed to retrieve messages', error: (error as Error).message });
    }
  });

  eventBus.on('tool:execute:before', async (input, output) => {
    const sessionId = input.sessionId || input.id || 'unknown';
    const toolName = input.toolName || input.name || 'unknown';
    sessionMonitor.recordToolCallStart(sessionId, toolName, input.args || input.parameters || {});
  });

  eventBus.on('tool:execute:after', async (input, output) => {
    const sessionId = input.sessionId || input.id || 'unknown';
    const toolName = input.toolName || input.name || 'unknown';
    const startTime = input.startTime || Date.now() - 100;
    sessionMonitor.recordToolCallEnd(sessionId, toolName, output, Date.now() - startTime);
  });

  console.log('   ✓ Event handlers registered');
  console.log('   Events: session:created, message:updated, session:deleted, session:idle, tool:execute:before, tool:execute:after');
  console.log();

  console.log('════════════════════════════════════════════════════════════');
  console.log('Architecture Layers:');
  console.log('  Core:      OpenCodeClient, SessionManager, EventBus, SessionMonitor');
  console.log('  Agents:    AgentRegistry (5 roles)');
  console.log('  Tools:     ToolRegistry (16 tools)');
  console.log('  Prompts:   PromptInjector');
  console.log('  Workflow:  WorkflowEngine, WorkflowLoader, Persistence, Visualizer, Orchestrator, Executor');
  console.log('════════════════════════════════════════════════════════════');
  console.log('Plugin Ready!');
  console.log();

  // 启动健康监控轮询
  agentOrchestrator.startHealthMonitor(10000);
  logger.info('Health monitor started (10s interval)');

  logger.info('Plugin v2.0 initialization complete');

  // 返回钩子
  return {
    ...eventBus.getHooks(),
    tool: toolRegistry.getToolDefinitions()
  };
};

function getDefaultConfig() {
  return {
    agents: {
      default: {
        id: 'default',
        name: '通用助手',
        system_prompt: '你是一个专业的编程助手。'
      }
    },
    plugin: {
      default_agent: 'default',
      subagent_auto_init: true
    }
  };
}

export default AgentRolePlugin;
