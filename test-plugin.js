// 测试插件是否正确导出工具
const pluginPath = '/home/wuching/project/test/.opencode/plugins/agent-role-manager/index.ts';

console.log('Testing plugin...');
console.log('Plugin path:', pluginPath);

// 模拟 opencode 上下文
const mockCtx = {
  project: {},
  client: {
    session: {
      get: () => {},
      create: () => {},
      update: () => {}
    },
    app: {
      log: () => {}
    }
  },
  $: {},
  directory: '/home/wuching/project/test',
  worktree: '/home/wuching/project/test'
};

// 动态导入插件
try {
  const plugin = require(pluginPath);
  console.log('Plugin loaded successfully');
  console.log('Plugin export type:', typeof plugin);
  console.log('Plugin default export:', typeof plugin.default);
  
  if (typeof plugin.default === 'function') {
    plugin.default(mockCtx).then(result => {
      console.log('Plugin initialized successfully');
      console.log('Plugin return value:', Object.keys(result || {}));
      if (result && result.tool) {
        console.log('Registered tools:', Object.keys(result.tool));
      }
    }).catch(err => {
      console.error('Plugin initialization failed:', err.message);
    });
  }
} catch (err) {
  console.error('Failed to load plugin:', err.message);
}
