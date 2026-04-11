/**
 * 模块导入/导出验证测试
 * 确保所有模块可以正确导入，无循环依赖
 */

import { describe, it, expect, beforeAll } from 'vitest';

describe('Module Import/Export Validation', () => {
  describe('Core Layer', () => {
    it('should import opencode-client', async () => {
      const module = await import('../../src/core/opencode-client');
      expect(module.createOpenCodeClient).toBeDefined();
      expect(typeof module.createOpenCodeClient).toBe('function');
    });

    it('should import session-manager', async () => {
      const module = await import('../../src/core/session-manager');
      expect(module.createSessionManager).toBeDefined();
      expect(typeof module.createSessionManager).toBe('function');
    });

    it('should import event-bus', async () => {
      const module = await import('../../src/core/event-bus');
      expect(module.createEventBus).toBeDefined();
      expect(typeof module.createEventBus).toBe('function');
    });
  });

  describe('Agents Layer', () => {
    it('should import agent-registry', async () => {
      const module = await import('../../src/agent-registry');
      expect(module.createAgentRegistry).toBeDefined();
      expect(typeof module.createAgentRegistry).toBe('function');
    });
  });

  describe('Tools Layer', () => {
    it('should import base-tool', async () => {
      const module = await import('../../src/tools/base-tool');
      expect(module.BaseTool).toBeDefined();
      expect(module.ToolContext).toBeDefined();
    });

    it('should import tool-registry', async () => {
      const module = await import('../../src/tools/tool-registry');
      expect(module.ToolRegistry).toBeDefined();
      expect(module.createToolRegistry).toBeDefined();
    });

    it('should import all tools from index', async () => {
      const module = await import('../../src/tools');
      
      expect(module.BaseTool).toBeDefined();
      expect(module.ToolRegistry).toBeDefined();
      expect(module.createToolRegistry).toBeDefined();
      
      // 检查所有工具类
      expect(module.SpawnSubAgentTool).toBeDefined();
      expect(module.SwitchAgentTool).toBeDefined();
      expect(module.GetCurrentAgentTool).toBeDefined();
      expect(module.ListAgentsTool).toBeDefined();
      expect(module.AgentRoleDiagnosticTool).toBeDefined();
    });

    it('should import individual tools', async () => {
      const spawnTool = await import('../../src/tools/implementations/spawn-subagent.tool');
      expect(spawnTool.SpawnSubAgentTool).toBeDefined();

      const switchTool = await import('../../src/tools/implementations/switch-agent.tool');
      expect(switchTool.SwitchAgentTool).toBeDefined();

      const getTool = await import('../../src/tools/implementations/get-current-agent.tool');
      expect(getTool.GetCurrentAgentTool).toBeDefined();

      const listTool = await import('../../src/tools/implementations/list-agents.tool');
      expect(listTool.ListAgentsTool).toBeDefined();

      const diagTool = await import('../../src/tools/implementations/agent-role-diagnostic.tool');
      expect(diagTool.AgentRoleDiagnosticTool).toBeDefined();
    });
  });

  describe('Prompts Layer', () => {
    it('should import prompt-injector', async () => {
      const module = await import('../../src/prompts/prompt-injector');
      expect(module.createPromptInjector).toBeDefined();
      expect(typeof module.createPromptInjector).toBe('function');
    });
  });

  describe('Utils', () => {
    it('should import logger', async () => {
      const module = await import('../../src/logger');
      expect(module.createLogger).toBeDefined();
      expect(typeof module.createLogger).toBe('function');
    });
  });

  describe('Plugin Entry Point', () => {
    it('should import main plugin', async () => {
      const module = await import('../../index');
      expect(module.AgentRolePlugin).toBeDefined();
      expect(module.default).toBeDefined();
      expect(typeof module.AgentRolePlugin).toBe('function');
    });

    it('should have working plugin function', async () => {
      const { AgentRolePlugin } = await import('../../index');
      
      // 模拟 opencode 上下文
      const mockCtx = {
        project: {},
        client: {
          session: {
            get: () => Promise.resolve({}),
            create: () => Promise.resolve({ id: 'test' }),
            update: () => Promise.resolve({})
          },
          app: {
            log: () => Promise.resolve()
          }
        },
        $: {},
        directory: '/home/wuching/project/test',
        worktree: '/home/wuching/project/test'
      };

      // 插件应该能初始化
      const result = await AgentRolePlugin(mockCtx);
      
      expect(result).toBeDefined();
      expect(result.tool).toBeDefined();
      
      // 检查所有工具是否已注册
      const tools = result.tool;
      expect(tools.spawn_subagent).toBeDefined();
      expect(tools.switch_agent).toBeDefined();
      expect(tools.get_current_agent).toBeDefined();
      expect(tools.list_agents).toBeDefined();
      expect(tools.agent_role_diagnostic).toBeDefined();
    });
  });

  describe('No Circular Dependencies', () => {
    it('should not have circular dependencies in core', async () => {
      // 通过成功导入来验证没有循环依赖
      const core = await import('../../src/core');
      expect(core).toBeDefined();
    });

    it('should not have circular dependencies in tools', async () => {
      const tools = await import('../../src/tools');
      expect(tools).toBeDefined();
    });
  });
});
