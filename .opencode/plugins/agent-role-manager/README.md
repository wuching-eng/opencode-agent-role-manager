# Agent Role Manager Plugin

一个用于 OpenCode 的 Agent 角色管理插件，支持为不同 Agent 配置角色、自动注入任务提示词，以及 SubAgent 继承机制。

## ⚠️ 重要提示

**OpenCode 使用冒号格式的事件名称**：
- `session:created` (不是 `session.created`)
- `message:updated` (不是 `message.updated`)
- `session:deleted` (不是 `session.deleted`)

如果插件加载了但没有起作用，请检查事件名称格式！

## 功能特性

- **角色配置管理**：通过 YAML 配置文件定义不同 Agent 角色
- **系统提示词注入**：自动为每个 Session 注入对应角色的系统提示词
- **任务模板系统**：预定义任务模板，支持变量替换
- **SubAgent 支持**：
  - 自动继承 Parent Agent 角色
  - 支持角色覆盖
  - 自动发送任务提示词
- **Agent 切换**：支持通过 `@agent_name` 指令切换角色
- **工具集成**：提供 spawn_subagent、switch_agent 等工具

## 快速开始

### 1. 安装

将插件文件复制到项目目录：
```bash
# 插件目录结构应该如下：
.opencode/
├── plugins/
│   └── agent-role-manager/
│       ├── index.ts          # 主入口
│       └── src/
│           ├── types.ts      # 类型定义
│           ├── logger.ts     # 日志模块
│           ├── config-loader.ts      # 配置加载
│           ├── agent-registry.ts     # Agent 注册表
│           ├── session-store.ts      # Session 存储
│           ├── prompt-injector.ts    # 提示词注入
│           ├── subagent-launcher.ts  # SubAgent 启动器
│           ├── tools.ts      # 工具定义
│           └── event-handlers.ts     # 事件处理
└── config/
    └── agents.yaml           # 配置文件
```

2. 安装依赖（如果需要）：
```bash
cd .opencode
npm install yaml zod
```

## 配置

编辑 `.opencode/config/agents.yaml` 配置 Agent 角色：

```yaml
agents:
  # 定义 Agent 角色
  frontend-dev:
    name: "前端开发专家"
    inherit_from: default  # 继承其他角色
    system_prompt: |
      你是前端开发专家，专注于 React、Vue 等技术...
    skills:
      - react
      - typescript
    task_templates:
      implement_component: |
        请实现以下组件：
        组件名称：{component_name}
        ...

plugin:
  default_agent: default
  subagent_auto_init: true
```

### 配置说明

#### Agent 定义

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | Agent 显示名称 |
| `system_prompt` | string | 系统提示词 |
| `inherit_from` | string | 继承的父角色（可选） |
| `skills` | string[] | 技能标签（可选） |
| `task_templates` | object | 任务模板（可选） |

#### 继承机制

子角色会自动合并父角色的 `system_prompt` 和 `skills`：
- `system_prompt`：子类内容在前，父类在后
- `skills`：去重合并

## 使用方式

### 1. 自动角色注入

创建 Session 时，插件会自动设置为默认角色并注入系统提示词。

### 2. Agent 切换

在对话中使用 `@agent_name` 指令切换角色：

```
@frontend-dev 帮我写一个 React 组件
```

### 3. 使用工具

#### spawn_subagent - 启动 SubAgent

```typescript
// 使用预定义模板
spawn_subagent({
  agent_role: "code-reviewer",
  task_type: "review_file",
  task_params: {
    file_path: "src/auth.ts",
    code: "..."
  }
})

// 使用自定义任务
spawn_subagent({
  agent_role: "frontend-dev",
  task_description: "请帮我优化这个组件的性能",
  inherit_role: true  // 是否继承角色（默认 true）
})
```

#### switch_agent - 切换当前 Agent

```typescript
switch_agent({
  agent: "backend-dev",
  reason: "需要处理 API 相关任务"
})
```

#### get_current_agent - 获取当前 Agent

```typescript
get_current_agent()
// 返回: { id, name, skills }
```

#### list_agents - 列出所有 Agent

```typescript
list_agents()
// 返回: { agents: [{ id, name, skills, has_templates }], count }
```

## 架构设计

### 模块结构

```
AgentRolePlugin
├── ConfigLoader      # 加载和解析 agents.yaml
├── AgentRegistry     # 管理 Agent 角色定义
├── SessionStore      # 存储 Session 的 Agent 状态
├── PromptInjector    # 注入系统提示词
├── SubAgentLauncher  # 处理 SubAgent 启动
├── Tools             # 定义插件工具
└── EventHandlers     # 处理 OpenCode 事件
```

### 事件处理

- **session.created**: 初始化 Session 的 Agent 状态
- **message.updated**: 处理 Agent 切换指令，注入系统提示词
- **session.deleted**: 清理 Session 状态

### 数据流

```
用户消息
  ↓
EventHandlers (message.updated)
  ↓
提取 @agent_name 指令 → 切换 Agent
  ↓
PromptInjector 注入系统提示词
  ↓
发送到 AI
```

## 日志

插件提供详细的日志记录，包括：
- 配置加载状态
- Session 初始化
- Agent 切换
- SubAgent 启动
- 任务注入

日志通过 OpenCode SDK 发送到服务器，同时输出到控制台。

## 扩展性

### 预留接口

为未来的上下文管理器集成预留了以下接口：

```typescript
// 上下文生成
"agent.context.generate": async (input, output) => { }

// 上下文注入
"agent.context.inject": async (input, output) => { }

// 工作流编排
"agent.workflow.step": async (input, output) => { }
```

### 配置文件预留字段

```yaml
agents:
  architect:
    context_generation:
      enabled: true
      output_format: "context_doc"
    subagent_launcher:
      enabled: true
      can_spawn: ["frontend-dev", "backend-dev"]
```

## 示例

### 场景1：前端开发任务

1. 用户输入：`@frontend-dev 帮我实现一个登录表单`
2. 插件检测到 `@frontend-dev`，切换到前端开发角色
3. 注入前端开发专家的系统提示词
4. AI 以角色身份响应

### 场景2：代码审查

1. 当前 Agent 分析需要审查代码
2. 调用 `spawn_subagent({ agent_role: "code-reviewer", task_type: "review_file", ... })`
3. 插件启动 SubAgent 并自动注入审查任务
4. SubAgent 执行代码审查

### 场景3：继承与覆盖

1. Parent Agent（架构师）启动 SubAgent
2. 默认继承架构师角色
3. 但指定 `target_agent: "frontend-dev"` 覆盖为前端开发角色
4. SubAgent 以前端开发角色执行

## 故障排除

### 常见问题

1. **配置文件未找到**
   - 确保 `.opencode/config/agents.yaml` 存在
   - 插件会使用默认配置继续运行

2. **Agent 不存在**
   - 检查配置文件中是否定义了该 Agent
   - 使用 `list_agents` 工具查看可用角色

3. **任务模板变量未替换**
   - 检查 `task_params` 是否包含所有必需变量
   - 查看日志中的 "unmatched variables" 警告

### 调试

启用详细日志：
```typescript
// 日志级别
LogLevel.DEBUG  // 最详细
LogLevel.INFO   // 默认
LogLevel.WARN   // 仅警告和错误
LogLevel.ERROR  // 仅错误
```

## 许可证

MIT
