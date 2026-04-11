# 多 Agent 协作工作流演示

## 场景：企业静态网站开发

### 工作流概览

```
┌─────────────┐
│   架构师     │ ─── 需求分析、任务分配
└──────┬──────┘
       │
       ├───────────────┬───────────────┐
       │               │               │
       ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  前端开发     │ │  后端开发     │ │  代码审查     │
│ (并行开发)    │ │ (并行开发)    │ │ (代码检查)    │
└──────┬───────┘ └──────┬───────┘ └──────────────┘
       │               │
       └───────┬───────┘
               │
               ▼
       ┌──────────────┐
       │  测试专家     │ ─── 质量保证、验收测试
       └──────┬───────┘
              │
     ┌────────┴────────┐
     │                 │
     ▼                 ▼
┌─────────┐      ┌─────────┐
│测试通过  │      │测试失败  │
└────┬────┘      └────┬────┘
     │                │
     │         ┌──────┴──────┐
     │         │             │
     │         ▼             ▼
     │  ┌───────────┐ ┌───────────┐
     │  │打回前端修复 │ │打回后端修复 │
     │  └─────┬─────┘ └─────┬─────┘
     │        └──────┬──────┘
     │               │
     └───────────────┘
                     │
                     ▼
              ┌───────────┐
              │ 项目交付  │
              └───────────┘
```

## 可用的 Agent 角色

1. **default** - 通用助手（基础编程帮助）
2. **frontend-dev** - 前端开发专家（React、Vue、TypeScript、CSS）
3. **backend-dev** - 后端开发专家（API、数据库、部署）
4. **code-reviewer** - 代码审查专家（质量、安全、性能）
5. **test-expert** - 测试专家（测试策略、质量保障）

## 工作流步骤

### 步骤 1: 架构师分析需求

```bash
opencode run "作为架构师，我需要为一个企业静态网站项目做需求分析和任务分配：

项目需求：
- 开发一个企业展示静态网站
- 包含首页、关于我们、产品展示、联系页面
- 需要响应式设计和动画效果

任务分配：
1. 前端开发：页面实现、样式、交互
2. 后端开发：API接口、表单处理、部署
3. 测试：跨浏览器测试、性能测试

请创建详细的技术方案。"
```

### 步骤 2: 并行启动开发

**启动前端开发：**
```bash
opencode run "使用 spawn_subagent 工具启动前端开发：
agent_role: frontend-dev
task_type: create_component
task_params:
  component_name: 企业网站前端
  description: 实现首页、关于、产品、联系页面，响应式设计，动画效果
技术要求: HTML5, CSS3, JavaScript, 响应式设计"
```

**启动后端开发（并行）：**
```bash
opencode run "使用 spawn_subagent 工具启动后端开发：
agent_role: backend-dev
task_type: implement_api
task_params:
  method: POST
  path: /api/contact
  description: 联系表单接口
task_description: 实现联系表单API、静态文件服务、SEO配置、部署脚本"
```

### 步骤 3: 代码审查（可选）

```bash
opencode run "使用 spawn_subagent 工具启动代码审查：
agent_role: code-reviewer
task_type: review_file
task_params:
  file_path: src/
  code: [前端和后端代码]
task_description: 审查代码质量、安全性、性能优化建议"
```

### 步骤 4: 启动测试

```bash
opencode run "使用 spawn_subagent 工具启动测试：
agent_role: test-expert
task_description: 执行全面测试：
1. 跨浏览器测试（Chrome/Firefox/Safari）
2. 移动端适配测试（iOS/Android）
3. 性能测试（加载时间 < 3s）
4. 功能测试（联系表单提交）
5. SEO 测试（元标签、结构化数据）

验收标准：
- 所有主流浏览器正常显示
- 移动端完美适配
- 性能评分 > 90
- 功能无缺陷"
```

### 步骤 5: 处理测试结果

**如果测试通过：**
```bash
opencode run "所有测试通过！项目可以交付。

总结：
- 前端：✅ 所有页面完成，响应式正常
- 后端：✅ API 工作正常，部署就绪
- 测试：✅ 所有验收标准通过

项目状态：完成 🎉"
```

**如果测试失败（示例）：**
```bash
opencode run "测试发现问题，需要修复：

问题列表：
1. ❌ 前端：Safari 浏览器下导航栏样式异常
2. ❌ 后端：联系表单提交后无响应
3. ❌ 性能：移动端图片加载过慢

执行方案：
1. 打回前端修复 Safari 兼容性问题
2. 打回后端修复表单提交逻辑
3. 前端优化图片加载（懒加载、压缩）

修复后重新测试。"
```

### 步骤 6: 迭代修复

**打回前端修复：**
```bash
opencode run "前端开发，请修复以下问题：

1. Safari 浏览器兼容性问题
   - 导航栏 flex 布局在 Safari 下显示异常
   - 需要添加 -webkit- 前缀

2. 移动端图片优化
   - 实现图片懒加载
   - 使用 WebP 格式
   - 添加响应式图片 srcset

请修复并重新提交。"
```

**打回后端修复：**
```bash
opencode run "后端开发，请修复以下问题：

联系表单 API 问题：
- 表单提交后没有返回成功响应
- 邮件发送功能未配置
- 需要添加表单验证和错误处理

请修复并重新提交。"
```

## 实用命令

### 查看所有 Agent
```bash
opencode run "使用 list_agents 工具查看所有可用的 Agent 角色"
```

### 切换当前 Agent
```bash
opencode run "使用 switch_agent 工具切换到 frontend-dev"
```

### 获取当前 Agent 信息
```bash
opencode run "使用 get_current_agent 工具查看当前 Agent"
```

### 运行诊断
```bash
opencode run "使用 agent_role_diagnostic 工具运行系统诊断"
```

## 工作流特点

✅ **并行开发** - 前端和后端可以同时进行  
✅ **角色分离** - 每个 Agent 专注于自己的领域  
✅ **质量保障** - 代码审查和测试阶段确保质量  
✅ **迭代修复** - 发现问题可以打回重新开发  
✅ **可追溯性** - 所有操作都有日志记录  

## 实际测试命令

你可以运行以下命令来测试工作流：

```bash
# 1. 查看可用 Agent
opencode run "列出所有可用的 Agent 角色"

# 2. 启动架构师分析
opencode run "@frontend-dev 我需要开发一个企业网站，请帮我设计页面结构"

# 3. 启动后端开发（并行）
opencode run "使用 spawn_subagent 工具启动 backend-dev，任务：实现 API 接口"

# 4. 查看当前 Agent
opencode run "获取当前 Agent 信息"

# 5. 运行诊断
opencode run "使用 agent_role_diagnostic 工具"
```
