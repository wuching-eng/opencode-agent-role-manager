/**
 * 极简测试插件 - 只记录日志
 */

export const AgentRolePlugin = async (ctx) => {
  console.log('═══════════════════════════════════════════');
  console.log('PLUGIN LOADED - Minimal Test Version');
  console.log('═══════════════════════════════════════════');
  console.log('Context keys:', Object.keys(ctx));
  console.log('Directory:', ctx.directory);
  console.log('');

  return {
    // 测试所有可能的事件名称格式
    'session:created': async (input, output) => {
      console.log('[EVENT] session:created triggered!');
      console.log('  input:', JSON.stringify(input, null, 2));
    },
    
    'session.created': async (input, output) => {
      console.log('[EVENT] session.created triggered!');
      console.log('  input:', JSON.stringify(input, null, 2));
    },

    'message:updated': async (input, output) => {
      console.log('[EVENT] message:updated triggered!');
      console.log('  input:', JSON.stringify(input, null, 2));
    },
    
    'message.updated': async (input, output) => {
      console.log('[EVENT] message.updated triggered!');
      console.log('  input:', JSON.stringify(input, null, 2));
    },

    'session:deleted': async (input, output) => {
      console.log('[EVENT] session:deleted triggered!');
    },
    
    'session.deleted': async (input, output) => {
      console.log('[EVENT] session.deleted triggered!');
    },

    // 简单的测试工具
    tool: {
      test_plugin: {
        description: '测试插件是否工作',
        parameters: {},
        execute: async (args, context) => {
          console.log('[TOOL] test_plugin executed!');
          console.log('  context:', Object.keys(context));
          return { success: true, message: 'Plugin is working!' };
        }
      }
    }
  };
};

export default AgentRolePlugin;
