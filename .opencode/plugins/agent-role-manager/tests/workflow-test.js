#!/usr/bin/env node
/**
 * 多 Agent 协作工作流测试
 * 演示：架构师 -> 前端/后端并行开发 -> 测试 -> 迭代
 */

import { AgentRolePlugin } from '../index.ts';

// 模拟 OpenCode 客户端
function createMockClient() {
  const sessions = new Map();
  const messages = new Map();
  
  return {
    session: {
      get: async ({ path }) => ({
        data: sessions.get(path.id) || { id: path.id, metadata: {} }
      }),
      create: async ({ body }) => {
        const id = `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const session = { 
          id, 
          parentId: body.parentId,
          title: body.title,
          metadata: body.metadata || {},
          messages: [],
          status: 'active'
        };
        sessions.set(id, session);
        messages.set(id, []);
        console.log(`[WORKFLOW] Session created: ${id} (${body.title || 'untitled'})`);
        return { data: session };
      },
      update: async ({ path, body }) => {
        const session = sessions.get(path.id) || { id: path.id };
        const updated = {
          ...session,
          ...body,
          metadata: { ...session.metadata, ...body.metadata }
        };
        sessions.set(path.id, updated);
        return { data: updated };
      },
      prompt: async ({ path, body }) => {
        const session = sessions.get(path.id);
        if (session) {
          const msg = {
            role: 'user',
            content: body.parts?.[0]?.text || '',
            noReply: body.noReply,
            timestamp: Date.now()
          };
          session.messages.push(msg);
          messages.get(path.id).push(msg);
          console.log(`[WORKFLOW] Task sent to ${path.id}: ${body.parts?.[0]?.text?.substring(0, 80)}...`);
        }
        return { data: { success: true } };
      }
    },
    app: {
      log: async ({ body }) => {
        console.log(`[LOG] ${body.level?.toUpperCase()}: ${body.message}`);
        return { data: { success: true } };
      }
    },
    _getSession: (id) => sessions.get(id),
    _getMessages: (id) => messages.get(id),
    _clear: () => {
      sessions.clear();
      messages.clear();
    }
  };
}

// 工作流步骤记录
const workflowLog = [];

function logStep(step, details = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    step,
    ...details
  };
  workflowLog.push(entry);
  console.log(`\n[WORKFLOW STEP] ${step}`);
  if (Object.keys(details).length > 0) {
    console.log('Details:', JSON.stringify(details, null, 2));
  }
}

// 模拟 Agent 工作
async function simulateAgentWork(agentType, task, duration = 1000) {
  console.log(`\n[AGENT] ${agentType} 开始工作...`);
  console.log(`Task: ${task}`);
  
  // 模拟工作时间
  await new Promise(resolve => setTimeout(resolve, duration));
  
  // 模拟工作结果（有 20% 概率失败，用于测试迭代流程）
  const success = Math.random() > 0.2;
  const result = success ? 'completed' : 'failed';
  
  console.log(`[AGENT] ${agentType} 工作${success ? '完成' : '失败'}!`);
  
  return {
    success,
    result: success ? `完成${task}` : `${task} - 需要修复`,
    agent: agentType
  };
}

// 主工作流
async function runWorkflow() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('多 Agent 协作工作流测试');
  console.log('场景：静态网站开发（架构师 -> 前后端并行 -> 测试 -> 迭代）');
  console.log('═══════════════════════════════════════════════════════════════\n');
  
  const client = createMockClient();
  
  // 初始化插件
  const ctx = {
    project: { name: 'static-website', path: process.cwd() },
    client,
    $: async () => ({ stdout: '', exitCode: 0 }),
    directory: process.cwd(),
    worktree: process.cwd(),
    log: () => {}
  };
  
  const plugin = await AgentRolePlugin(ctx);
  
  logStep('初始化工作流', { plugin: 'AgentRoleManager' });
  
  // ═══════════════════════════════════════════════════════════
  // 阶段 1: 架构师分析需求
  // ═══════════════════════════════════════════════════════════
  logStep('阶段 1: 架构师分析需求并创建任务');
  
  // 创建架构师 Session
  const architectSession = await client.session.create({
    body: {
      title: '架构师 - 需求分析',
      metadata: { agentRole: 'architect' }
    }
  });
  
  // 架构师创建任务
  const tasks = {
    frontend: {
      title: '前端开发 - 静态网站页面',
      requirements: [
        '首页设计（响应式布局）',
        '关于我们页面',
        '产品展示页面',
        '联系页面',
        'CSS 样式和动画效果'
      ],
      tech: ['HTML5', 'CSS3', 'JavaScript', '响应式设计']
    },
    backend: {
      title: '后端开发 - API 和部署',
      requirements: [
        '静态文件服务配置',
        '基础 API 接口（联系表单）',
        'SEO 优化配置',
        '部署脚本'
      ],
      tech: ['Node.js', 'Express', 'Nginx']
    },
    test: {
      title: '测试 - 质量保证',
      requirements: [
        '跨浏览器测试',
        '移动端适配测试',
        '性能测试',
        '功能测试'
      ],
      criteria: ['Chrome/Firefox/Safari 兼容', '移动端完美显示', '加载时间 < 3s']
    }
  };
  
  console.log('\n📋 架构师排定的任务：');
  console.log('前端任务:', tasks.frontend.title);
  console.log('- 要求:', tasks.frontend.requirements.join(', '));
  console.log('\n后端任务:', tasks.backend.title);
  console.log('- 要求:', tasks.backend.requirements.join(', '));
  console.log('\n测试任务:', tasks.test.title);
  console.log('- 验收标准:', tasks.test.criteria.join(', '));
  
  // ═══════════════════════════════════════════════════════════
  // 阶段 2: 并行启动前端和后端开发
  // ═══════════════════════════════════════════════════════════
  logStep('阶段 2: 并行启动前端和后端开发');
  
  // 启动前端开发 SubAgent
  const frontendResult = await plugin.tool.spawn_subagent.execute(
    {
      agent_role: 'frontend-dev',
      task_description: `开发静态网站前端页面\n\n任务详情：\n${tasks.frontend.requirements.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n\n技术要求：${tasks.frontend.tech.join(', ')}`,
      task_params: {
        pages: '首页,关于我们,产品展示,联系',
        responsive: true,
        animations: true
      }
    },
    { 
      sessionId: architectSession.data.id,
      sessionID: architectSession.data.id 
    }
  );
  
  console.log('\n🎨 前端开发启动:', frontendResult);
  
  // 启动后端开发 SubAgent
  const backendResult = await plugin.tool.spawn_subagent.execute(
    {
      agent_role: 'backend-dev',
      task_description: `开发后端服务和部署配置\n\n任务详情：\n${tasks.backend.requirements.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n\n技术要求：${tasks.backend.tech.join(', ')}`,
      task_params: {
        api_endpoints: '/contact',
        static_server: true,
        seo: true
      }
    },
    { 
      sessionId: architectSession.data.id,
      sessionID: architectSession.data.id 
    }
  );
  
  console.log('\n⚙️  后端开发启动:', backendResult);
  
  // ═══════════════════════════════════════════════════════════
  // 阶段 3: 模拟并行开发工作
  // ═══════════════════════════════════════════════════════════
  logStep('阶段 3: 并行开发进行中...');
  
  // 并行执行前端和后端工作
  const [frontendWork, backendWork] = await Promise.all([
    simulateAgentWork('前端开发', '实现页面和样式', 2000),
    simulateAgentWork('后端开发', '实现API和部署', 2000)
  ]);
  
  console.log('\n📊 并行开发结果：');
  console.log('- 前端:', frontendWork.success ? '✅ 完成' : '❌ 失败');
  console.log('- 后端:', backendWork.success ? '✅ 完成' : '❌ 失败');
  
  // ═══════════════════════════════════════════════════════════
  // 阶段 4: 测试阶段
  // ═══════════════════════════════════════════════════════════
  logStep('阶段 4: 启动测试阶段');
  
  // 启动测试 SubAgent
  const testResult = await plugin.tool.spawn_subagent.execute(
    {
      agent_role: 'test-expert',
      task_description: `测试静态网站质量\n\n测试项目：\n${tasks.test.requirements.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n\n验收标准：\n${tasks.test.criteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
      task_params: {
        browsers: ['Chrome', 'Firefox', 'Safari'],
        mobile: true,
        performance: true
      }
    },
    { 
      sessionId: architectSession.data.id,
      sessionID: architectSession.data.id 
    }
  );
  
  console.log('\n🧪 测试阶段启动:', testResult);
  
  // 模拟测试工作
  const testWork = await simulateAgentWork('测试专家', '执行全面测试', 1500);
  
  // ═══════════════════════════════════════════════════════════
  // 阶段 5: 处理测试结果（迭代循环）
  // ═══════════════════════════════════════════════════════════
  let iteration = 0;
  let allTestsPassed = false;
  
  while (!allTestsPassed && iteration < 3) {
    iteration++;
    logStep(`阶段 5.${iteration}: 处理测试结果`, { iteration });
    
    // 模拟测试结果（基于开发结果和随机因素）
    const testIssues = [];
    if (!frontendWork.success) {
      testIssues.push('前端: 页面响应式布局问题');
    }
    if (!backendWork.success) {
      testIssues.push('后端: API 接口返回错误');
    }
    if (Math.random() > 0.6) {
      testIssues.push('性能: 页面加载时间超过 3 秒');
    }
    if (Math.random() > 0.7) {
      testIssues.push('兼容性: Safari 浏览器显示异常');
    }
    
    if (testIssues.length === 0) {
      allTestsPassed = true;
      console.log('\n✅ 所有测试通过！项目可以交付。');
    } else {
      console.log('\n❌ 测试发现问题，需要修复：');
      testIssues.forEach(issue => console.log(`  - ${issue}`));
      
      // ═══════════════════════════════════════════════════════════
      // 阶段 6: 打回开发修复
      // ═══════════════════════════════════════════════════════════
      logStep(`阶段 6.${iteration}: 打回开发修复`);
      
      // 确定需要修复的部分
      const needFrontendFix = testIssues.some(i => i.includes('前端') || i.includes('响应式') || i.includes('性能'));
      const needBackendFix = testIssues.some(i => i.includes('后端') || i.includes('API'));
      
      if (needFrontendFix) {
        console.log('\n🔄 打回前端开发修复...');
        const frontendFix = await simulateAgentWork('前端开发', '修复响应式布局问题', 1500);
        if (frontendFix.success) {
          console.log('✅ 前端修复完成');
        }
      }
      
      if (needBackendFix) {
        console.log('\n🔄 打回后端开发修复...');
        const backendFix = await simulateAgentWork('后端开发', '修复 API 接口问题', 1500);
        if (backendFix.success) {
          console.log('✅ 后端修复完成');
        }
      }
      
      console.log('\n🔄 重新测试...');
    }
  }
  
  // ═══════════════════════════════════════════════════════════
  // 工作流总结
  // ═══════════════════════════════════════════════════════════
  logStep('工作流完成', { 
    totalIterations: iteration,
    success: allTestsPassed 
  });
  
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('工作流执行总结');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`总迭代次数: ${iteration}`);
  console.log(`最终结果: ${allTestsPassed ? '✅ 项目成功交付' : '❌ 达到最大迭代次数，需要人工介入'}`);
  console.log('\n参与的 Agent:');
  console.log('- 架构师: 需求分析和任务分配');
  console.log('- 前端开发: 页面实现和样式');
  console.log('- 后端开发: API 和部署配置');
  console.log('- 测试专家: 质量保证和验收');
  console.log('\n═══════════════════════════════════════════════════════════════\n');
  
  return {
    success: allTestsPassed,
    iterations: iteration,
    log: workflowLog
  };
}

// 运行工作流
runWorkflow().then(result => {
  console.log('工作流执行完成:', result.success ? '成功' : '失败');
  process.exit(result.success ? 0 : 1);
}).catch(error => {
  console.error('工作流执行错误:', error);
  process.exit(1);
});
