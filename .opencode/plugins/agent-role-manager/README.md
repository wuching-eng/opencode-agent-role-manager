# Agent Role Manager Plugin v2.0

OpenCode 插件，提供 **Agent 角色管理**、**SubAgent 编排** 和 **工作流编排** 三大能力。

## 架构概览

采用分层架构：

```
┌─────────────────────────────────────────────────────────────┐
│  Workflow Layer                                             │
│  WorkflowEngine · WorkflowLoader · Persistence · Visualizer │
│  AgentOrchestrator · WorkflowExecutor                       │
├─────────────────────────────────────────────────────────────┤
│  Tools Layer                                                │
│  spawn_subagent · switch_agent · get_current_agent          │
│  list_agents · list_models · agent_role_diagnostic          │
│  list_workflows · run_workflow · pause_workflow             │
│  resume_workflow · get_workflow_status · visualize_workflow │
│  interrupt_agent · resume_agent · list_active_sessions      │
├─────────────────────────────────────────────────────────────┤
│  Agents Layer                                               │
│  AgentRegistry (default / frontend-dev / backend-dev ...)   │
├─────────────────────────────────────────────────────────────┤
│  Prompts Layer                                              │
│  PromptInjector (系统提示词注入 · 任务模板渲染)              │
├─────────────────────────────────────────────────────────────┤
│  Core Layer                                                 │
│  OpenCodeClient · SessionManager · EventBus · SessionMonitor│
└─────────────────────────────────────────────────────────────┘
```

## 安装与配置

### 1. 目录结构

```
.opencode/
├── plugins/
│   └── agent-role-manager/          # 本插件
│       ├── index.ts                 # 入口
│       ├── src/
│       │   ├── core/                # OpenCodeClient, SessionManager, EventBus, SessionMonitor
│       │   ├── workflow/            # WorkflowEngine, AgentOrchestrator, WorkflowExecutor
│       │   ├── tools/               # 15 个工具实现
│       │   ├── prompts/             # PromptInjector
│       │   └── agent-registry.ts    # AgentRegistry
│       └── tests/                   # 单元测试
├── workflows/                       # 工作流定义 (JSON)
└── config/
    └── agents.json                  # Agent 配置文件
```

### 2. Agent 配置

编辑 `.opencode/config/agents.json`：

```json
{
  "agents": {
    "default": {
      "id": "default",
      "name": "通用助手",
      "system_prompt": "你是一个专业的编程助手。"
    },
    "frontend-dev": {
      "id": "frontend-dev",
      "name": "前端开发",
      "system_prompt": "你是前端开发专家，擅长 React 和 TypeScript。",
      "skills": ["react", "typescript"],
      "task_templates": {
        "create_component": "请实现组件：{name}"
      }
    },
    "backend-dev": {
      "id": "backend-dev",
      "name": "后端开发",
      "system_prompt": "你是后端开发专家，擅长 API 设计。"
    },
    "code-reviewer": {
      "id": "code-reviewer",
      "name": "代码审查",
      "system_prompt": "你是一位严格的代码审查员，关注性能与可维护性。"
    }
  },
  "plugin": {
    "default_agent": "default",
    "subagent_auto_init": true
  }
}
```

## 工具速查

### Agent 管理

| 工具 | 说明 | 示例 |
|------|------|------|
| `list_agents` | 列出所有可用 Agent | `{}` |
| `get_current_agent` | 获取当前 Session 的 Agent | `{}` |
| `switch_agent` | 切换当前 Agent | `{"agent": "frontend-dev"}` |
| `spawn_subagent` | 启动 SubAgent 执行任务 | `{"agent_role": "code-reviewer", "task_description": "审查 src/index.ts"}` |
| `list_models` | 列出当前可用的 AI 模型和提供商 | `{"provider": "anthropic", "verbose": true}` |
| `agent_role_diagnostic` | 诊断 Agent 和 Session 状态 | `{}` |

### 工作流编排

| 工具 | 说明 | 示例 |
|------|------|------|
| `list_workflows` | 列出所有工作流定义 | `{}` |
| `run_workflow` | 执行工作流 | `{"name": "website-dev", "variables": {"output_dir": "example/output"}}` |
| `pause_workflow` | 暂停工作流实例 | `{"instance_id": "xxx"}` |
| `resume_workflow` | 恢复工作流实例 | `{"instance_id": "xxx"}` |
| `get_workflow_status` | 查询工作流状态 | `{"instance_id": "xxx"}` |
| `visualize_workflow` | 生成工作流可视化 | `{"name": "website-dev"}` |
| `interrupt_agent` | 中断正在运行的 Agent | `{"session_id": "xxx"}` |
| `resume_agent` | 恢复被中断的 Agent | `{"session_id": "xxx"}` |
| `list_active_sessions` | 列出活跃 Session | `{}` |

## 工作流系统

### 核心能力

1. **顺序执行**：按依赖关系自动编排节点执行顺序
2. **并行执行**：支持 `parallel: true` 的节点并行运行
3. **循环反馈** (`loops`)：当 gate 节点输出包含失败关键词时，自动重置指定节点并重新执行
4. **Agent 降级**：节点配置的 Agent 不存在时，自动回退到 `default`

### 工作流定义示例

```json
{
  "id": "test-loop",
  "name": "循环反馈测试",
  "nodes": [
    {
      "id": "coder",
      "agent": "frontend-dev",
      "description": "创建 HTML 页面，包含 VERSION: X"
    },
    {
      "id": "reviewer",
      "agent": "code-reviewer",
      "description": "检查 VERSION 是否为 2，若不是返回 FAIL"
    }
  ],
  "loops": [
    {
      "gateNode": "reviewer",
      "resetNodes": ["coder"],
      "maxIterations": 2,
      "failureKeywords": ["FAIL", "失败"]
    }
  ]
}
```

字段说明：
- `gateNode`: 负责验收的节点
- `resetNodes`: 验收不通过时需要重新执行的节点
- `maxIterations`: 最大重试次数
- `failureKeywords`: 判定为失败的关键词列表（不区分大小写）

### 运行工作流

```bash
# 通过 CLI 运行
opencode run "run_workflow({ name: 'test-loop', variables: { output_dir: 'example/test-loop' } })"

# 或在工作流定义中直接配置节点
```

## 快速示例

### 示例 1：切换 Agent 并提问

```
@frontend-dev 帮我写一个带 props 的 React Button 组件
```

插件会自动：
1. 检测到 `@frontend-dev`
2. 切换当前 Session 的 Agent 为 `frontend-dev`
3. 注入前端开发专家的系统提示词
4. 将清理后的内容发送给 AI

### 示例 2：启动 SubAgent 做代码审查

```typescript
spawn_subagent({
  agent_role: "code-reviewer",
  task_description: "请审查 src/auth.ts，关注安全漏洞和边界条件。"
})
```

插件会自动：
1. 创建一个 SubSession
2. 将 SubSession 的 Agent 设为 `code-reviewer`
3. 发送任务描述作为上下文注入（`noReply: true`）
4. 返回 SubAgent 的 Session ID

### 示例 3：运行并行工作流

```json
{
  "id": "test-parallel",
  "nodes": [
    { "id": "setup", "agent": "default" },
    { "id": "frontend", "agent": "frontend-dev", "parallel": true, "dependencies": ["setup"] },
    { "id": "backend", "agent": "backend-dev", "parallel": true, "dependencies": ["setup"] },
    { "id": "merge", "agent": "default", "dependencies": ["frontend", "backend"] }
  ]
}
```

执行命令：
```bash
opencode run "run_workflow({ name: 'test-parallel', variables: { output_dir: 'example/test-parallel' } })"
```

### 示例 4：查询可用模型

```typescript
list_models({ provider: "anthropic", verbose: true })
```

输出示例：
```
可用模型列表（共 2 个）

【Provider: anthropic】Anthropic (2 个模型)
------------------------------------------------------------
  • claude-3-5-sonnet-20241022
    名称: Claude 3.5 Sonnet
    能力: tool-call, reasoning, vision
    状态: active
    价格: $3/1K in, $15/1K out
    上下文: 200,000 tokens
    最大输出: 8,192 tokens
```

## 端到端验证

项目已内置 3 个测试工作流，用于验证框架核心能力：

```bash
# 1. 循环反馈
opencode run "run_workflow({ name: 'test-loop', variables: { output_dir: 'example/test-loop' } })"
# 预期: example/test-loop/page.html 中最终包含 VERSION: 2

# 2. 并行执行
opencode run "run_workflow({ name: 'test-parallel', variables: { output_dir: 'example/test-parallel' } })"
# 预期: example/test-parallel/ 下同时生成 frontend.html 和 backend.js

# 3. Agent 降级
opencode run "run_workflow({ name: 'test-fallback', variables: { output_dir: 'example/test-fallback' } })"
# 预期: 使用不存在的 agent 时自动 fallback 到 default，并生成 fallback.txt
```

## 事件与生命周期

插件监听以下 OpenCode 事件：

| 事件 | 作用 |
|------|------|
| `session:created` | 初始化 Session 的默认 Agent |
| `message:updated` | 解析 `@agent` 切换指令、注入系统提示词、处理 workflow agent 完成回调 |
| `session:deleted` | 清理 Session 状态 |
| `session:idle` | 作为 workflow agent 完成的 fallback 回调 |
| `tool:execute:before` / `tool:execute:after` | 记录工具调用到 SessionMonitor |

## 故障排查

### Agent 切换不生效
- 确认事件名称使用**冒号格式**：`message:updated`（不是 `message.updated`）
- 确认 `agents.json` 中定义了目标 Agent

### 工作流卡住或节点未完成
- 检查节点 agent 名称是否正确（错误的会自动 fallback 到 `default`，可能导致行为不符预期）
- 查看 `.opencode/workflow-state/` 中的状态文件
- 使用 `list_active_sessions` 查看是否有 pending agent

### 模型列表为空
- 确认已配置 provider API key（运行 `/connect` 或 `opencode auth login`）
- 使用 `opencode models` CLI 命令交叉验证

## 开发

### 运行测试

```bash
cd .opencode/plugins/agent-role-manager
npx vitest run
```

### 文件导航

| 功能 | 入口文件 |
|------|----------|
| 工具定义 | `src/tools/implementations/*.tool.ts` |
| 工作流执行 | `src/workflow/workflow-executor.ts` |
| Agent 编排 | `src/workflow/agent-orchestrator.ts` |
| 配置加载 | 读取 `.opencode/config/agents.json` |
| 工作流配置 | `.opencode/workflows/*.json` |

## 许可证

MIT
