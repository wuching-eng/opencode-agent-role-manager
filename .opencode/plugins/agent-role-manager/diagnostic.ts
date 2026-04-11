/**
 * 插件诊断工具
 * 用于在 OpenCode 中检查插件状态
 */

export const AgentRolePlugin = async (ctx) => {
  const { project, client, $, directory, worktree } = ctx;

  console.log('═'.repeat(60));
  console.log('Agent Role Manager Plugin - Diagnostic Mode');
  console.log('═'.repeat(60));
  console.log();

  // 1. 检查上下文
  console.log('1. Checking OpenCode Context...');
  console.log('   Directory:', directory);
  console.log('   Worktree:', worktree);
  console.log('   Has client:', !!client);
  console.log('   Has project:', !!project);
  console.log('   ✓ Context check complete');
  console.log();

  // 2. 检查配置文件
  console.log('2. Checking Configuration...');
  try {
    const fs = await import('fs');
    const path = await import('path');
    const configPath = path.join(directory, '.opencode', 'config', 'agents.yaml');
    
    if (fs.existsSync(configPath)) {
      console.log('   Config file exists:', configPath);
      const content = fs.readFileSync(configPath, 'utf-8');
      console.log('   Config size:', content.length, 'bytes');
      console.log('   ✓ Configuration check complete');
    } else {
      console.log('   ⚠ Config file not found at:', configPath);
      console.log('   Will use default configuration');
    }
  } catch (error) {
    console.log('   ✗ Error checking config:', error.message);
  }
  console.log();

  // 3. 测试客户端方法
  console.log('3. Testing OpenCode Client...');
  try {
    if (client?.session?.get) {
      console.log('   ✓ client.session.get available');
    } else {
      console.log('   ✗ client.session.get not available');
    }

    if (client?.session?.create) {
      console.log('   ✓ client.session.create available');
    } else {
      console.log('   ✗ client.session.create not available');
    }

    if (client?.session?.update) {
      console.log('   ✓ client.session.update available');
    } else {
      console.log('   ✗ client.session.update not available');
    }

    if (client?.app?.log) {
      console.log('   ✓ client.app.log available');
    } else {
      console.log('   ✗ client.app.log not available');
    }
  } catch (error) {
    console.log('   ✗ Error testing client:', error.message);
  }
  console.log();

  // 4. 尝试加载主要模块
  console.log('4. Testing Module Loading...');
  try {
    const { createLogger } = await import('./src/logger.ts');
    console.log('   ✓ logger module loaded');

    const { createConfigLoader } = await import('./src/config-loader.ts');
    console.log('   ✓ config-loader module loaded');

    const { createAgentRegistry } = await import('./src/agent-registry.ts');
    console.log('   ✓ agent-registry module loaded');

    console.log('   ✓ All modules loaded successfully');
  } catch (error) {
    console.log('   ✗ Error loading modules:', error.message);
    console.log('   Stack:', error.stack);
    return {};
  }
  console.log();

  // 5. 返回诊断用的钩子
  console.log('5. Registering Diagnostic Hooks...');
  console.log();

  return {
    // 诊断钩子
    'session:created': async (input, output) => {
      console.log('[DIAGNOSTIC] session:created triggered');
      console.log('  Input keys:', Object.keys(input));
      console.log('  sessionId:', input.sessionId);
      console.log('  id:', input.id);
      console.log('  parentSessionId:', input.parentSessionId);
      console.log('  has metadata:', !!input.metadata);
      console.log();
    },

    'message:updated': async (input, output) => {
      console.log('[DIAGNOSTIC] message:updated triggered');
      console.log('  Input keys:', Object.keys(input));
      console.log('  sessionId:', input.sessionId);
      console.log('  message role:', input.message?.role);
      console.log('  message content:', input.message?.content?.substring(0, 50));
      console.log('  Output keys:', Object.keys(output));
      console.log();
    },

    'session:deleted': async (input, output) => {
      console.log('[DIAGNOSTIC] session:deleted triggered');
      console.log('  Input keys:', Object.keys(input));
      console.log('  sessionId:', input.sessionId);
      console.log();
    },

    // 诊断工具
    tool: {
      agent_role_diagnostic: {
        description: '运行 Agent Role Manager 诊断',
        parameters: {},
        execute: async (args, context) => {
          console.log('[DIAGNOSTIC] Tool executed');
          console.log('  Context keys:', Object.keys(context));
          console.log('  Args:', args);
          
          return {
            status: 'ok',
            message: 'Diagnostic tool executed successfully',
            timestamp: new Date().toISOString()
          };
        }
      }
    }
  };
};

export default AgentRolePlugin;
