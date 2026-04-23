# OpenCode Agent Role Manager

[![Tests](https://img.shields.io/badge/tests-22%2F22%20passing-brightgreen)](https://github.com/wuching-eng/opencode-agent-role-manager/actions)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/typescript-5.9-blue)](https://www.typescriptlang.org/)

> 一个功能强大的 OpenCode 插件，提供工作流编排、Agent 角色管理、进度追踪和断点续传功能。

## 🌟 核心特性

- **工作流编排** - 定义和执行多步骤工作流，支持依赖关系和循环迭代
- **Agent 角色管理** - 10+ 种专业 Agent 角色，覆盖开发、测试、解析等场景
- **进度可视化** - TUI Toast 通知 + 终端日志双重进度显示
- **断点续传** - 长时间任务中断后可从断点恢复，不丢失进度
- **心跳自动保存** - 每 30 秒自动保存状态，防止意外关机
- **工具扩展** - 16+ 个内置工具，支持自定义扩展

## 📐 架构设计

```
Agent Role Manager Plugin v2.0
├── Core 层          # OpenCodeClient, SessionManager, EventBus, SessionMonitor
├── Agents 层        # AgentRegistry (10+ 角色)
├── Tools 层         # ToolRegistry (16+ 工具)
├── Prompts 层       # PromptInjector
├── Workflow 层      # WorkflowEngine, Executor, Persistence, Loader
└── UI 层            # ProgressReporter (TUI Toast + Log)
```

## 🚀 快速开始

### 安装

1. 克隆仓库到 OpenCode 项目目录：
```bash
git clone https://github.com/wuching-eng/opencode-agent-role-manager.git
```

2. 在 `opencode.json` 中配置插件：
```json
{
  "plugin": [
    "./.opencode/plugins/agent-role-manager/index.ts"
  ]
}
```

3. 安装依赖：
```bash
cd .opencode/plugins/agent-role-manager
npm install
```

### 运行工作流

```bash
# 列出所有工作流
list_workflows

# 运行网站开发工作流
run_workflow(workflow_id="website-dev")

# 运行小说解析工作流（支持百万字长篇）
run_workflow(workflow_id="novel-parser-batch")

# 运行插件迭代开发工作流
run_workflow(workflow_id="plugin-iteration")
```

## 📊 工作流系统

### 内置工作流（12 个）

| 工作流 | 说明 | 节点数 |
|--------|------|--------|
| `website-dev` | 企业网站开发完整流程 | 5 |
| `simple-website` | 快速生成静态网页 | 1 |
| `novel-parser-douluo` | 斗罗大陆小说解析 | 4 |
| `novel-parser-batch` | **通用小说层级解析（循环分批）** | 5 |
| `plugin-iteration` | 插件迭代开发（coder→tester→循环） | 4 |
| `test-loop` | 测试循环反馈 | 2 |
| `test-parallel` | 测试并行执行 | 4 |
| `test-fallback` | 测试 Agent 降级 | 2 |

### 工作流定义示例

```json
{
  "id": "plugin-iteration",
  "name": "插件迭代开发工作流",
  "version": "1.0",
  "nodes": [
    {
      "id": "analyze",
      "agent": "plugin-coder",
      "action": "analyze_requirement"
    },
    {
      "id": "implement",
      "agent": "plugin-coder",
      "action": "implement_code",
      "dependencies": ["analyze"]
    },
    {
      "id": "test",
      "agent": "plugin-tester",
      "action": "run_tests",
      "dependencies": ["implement"]
    }
  ],
  "loops": [
    {
      "gateNode": "review_gate",
      "resetNodes": ["implement"],
      "maxIterations": 5,
      "failureKeywords": ["STATUS: FAIL"]
    }
  ]
}
```

## 🤖 Agent 角色（10 个）

| Agent | 说明 | 技能数 |
|-------|------|--------|
| `default` | 通用助手 | 1 |
| `frontend-dev` | 前端开发专家 | 5 |
| `backend-dev` | 后端开发专家 | 4 |
| `code-reviewer` | 代码审查专家 | 2 |
| `test-expert` | 测试专家 | 3 |
| `plugin-coder` | 插件开发工程师 | 3 |
| `plugin-tester` | 插件测试工程师 | 3 |
| `novel-chapter-parser` | 小说章节解析器 | 2 |
| `novel-volume-integrator` | 小说卷整合器 | 2 |
| `novel-global-fusion` | 小说全局融合器 | 2 |

## 🛠️ 内置工具（16 个）

### 工作流工具
- `run_workflow` - 启动工作流同步顺序执行
- `list_workflows` - 列出所有可用工作流
- `get_workflow_status` - 获取工作流执行状态
- `pause_workflow` - 暂停工作流
- `resume_workflow` - **恢复中断的工作流** ⭐
- `visualize_workflow` - 可视化工作流结构

### Agent 工具
- `spawn_subagent` - 启动子 Agent 执行任务
- `switch_agent` - 切换当前会话的 Agent
- `get_current_agent` - 获取当前 Agent 信息
- `list_agents` - 列出所有可用 Agent
- `interrupt_agent` - 中断 Agent 执行
- `resume_agent` - 恢复被中断的 Agent
- `list_active_sessions` - 列出活跃会话

### 其他工具
- `list_models` - 列出所有可用 AI 模型
- `agent_role_diagnostic` - Agent 角色诊断
- `preprocess_novel` - 小说预处理（分批切分）

## 📈 进度追踪

### TUI Toast 通知

每个节点完成时，OpenCode TUI 右上角会弹出 Toast：

```
┌─────────────────────────────────┐
│ [Workflow Running]              │
│ 33% (1/3) | Current: step2      │
└─────────────────────────────────┘
```

**修复了 SDK 调用格式问题** - 使用平铺参数 `{title, message, variant, duration}` 而非嵌套 `{body:{...}}`

### 终端日志进度条

```
📊 [UI] Workflow Running: [███████░░░░░░░░░░░░░] 33% (1/3)
📊 [UI] Node step2 Completed: [█████████████░░░░░░░] 67% (2/3)
📊 [UI] Workflow Completed: [████████████████████] 100% (3/3)
```

## 💾 断点续传

### 使用场景

长时间任务（如百万字小说解析）执行中系统意外关机，重启后可从断点继续：

```bash
# 1. 检查可恢复的工作流
resume_workflow(instance_id="xxx")

# 2. 输出结果
# 工作流已恢复并准备继续执行
# 实例 ID: xxx
# 完成节点: 2/5
# 待执行节点: 3
# 恢复次数: 1

# 3. 继续执行
run_workflow(workflow_id="novel-parser-batch", instance_id="xxx")
```

### 恢复策略

- ✅ 自动跳过已完成的节点
- ✅ 从第一个 `pending`/`failed` 节点继续
- ✅ 保留已完成的节点输出作为上下文
- ✅ 支持失败状态重试
- ✅ 每 30 秒自动保存（Heartbeat）

### 状态追踪字段

```typescript
interface WorkflowState {
  instanceId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  nodeStatuses: NodeStatus[];
  context?: Record<string, any>;
  startedAt?: string;
  completedAt?: string;
  resumedAt?: string;      // 上次恢复时间
  resumeCount?: number;    // 恢复次数
  lastSavedAt?: string;    // 上次保存时间
}
```

## 🧪 测试覆盖

```bash
cd .opencode/plugins/agent-role-manager/tests

# 运行所有测试
npm test

# E2E 测试
npx vitest run e2e/resume-e2e.test.ts        # 4/4 ✅

# 集成测试
npx vitest run integration/resume-integration.test.ts  # 4/4 ✅

# 单元测试
npx vitest run unit/ui/tui-reporter.test.ts   # 8/8 ✅
npx vitest run unit/workflow/resume.test.ts   # 6/6 ✅
```

| 类型 | 测试数 | 状态 |
|------|--------|------|
| E2E | 4 | ✅ |
| 集成 | 4 | ✅ |
| 单元 | 14 | ✅ |
| **总计** | **22** | **✅** |

## 📁 项目结构

```
.
├── .opencode/
│   ├── config/
│   │   └── agents.json              # Agent 角色配置
│   ├── plugins/
│   │   └── agent-role-manager/
│   │       ├── index.ts             # 插件入口
│   │       ├── src/
│   │       │   ├── core/            # Core 层
│   │       │   │   ├── event-bus.ts
│   │       │   │   ├── opencode-client.ts
│   │       │   │   ├── session-manager.ts
│   │       │   │   └── session-monitor.ts
│   │       │   ├── ui/              # UI 层
│   │       │   │   ├── progress-reporter.ts
│   │       │   │   ├── tui-reporter.ts      # TUI Toast
│   │       │   │   └── log-reporter.ts      # 日志进度
│   │       │   ├── workflow/        # Workflow 层
│   │       │   │   ├── workflow-engine.ts
│   │       │   │   ├── workflow-executor.ts  # 执行器 + Heartbeat
│   │       │   │   ├── workflow-persistence.ts # 持久化 + canResume
│   │       │   │   ├── workflow-loader.ts
│   │       │   │   └── agent-orchestrator.ts
│   │       │   ├── tools/           # Tools 层
│   │       │   │   ├── tool-registry.ts
│   │       │   │   ├── base-tool.ts
│   │       │   │   └── implementations/
│   │       │   │       ├── run-workflow.tool.ts
│   │       │   │       ├── resume-workflow.tool.ts
│   │       │   │       └── ... (14 more)
│   │       │   ├── types.ts
│   │       │   └── logger.ts
│   │       └── tests/
│   │           ├── e2e/
│   │           ├── integration/
│   │           └── unit/
│   └── workflows/                   # 工作流定义
│       ├── plugin-iteration.json
│       ├── website-dev.json
│       ├── novel-parser-batch.json
│       └── ... (12 total)
├── docs/
│   └── superpowers/
│       ├── specs/                   # 设计文档
│       └── plans/                   # 实现计划
└── opencode.json                    # OpenCode 配置
```

## 📋 设计文档

- [工作流进度UI修复与持久化设计](docs/superpowers/specs/2026-04-22-workflow-ui-persistence-design.md)
- [实现计划](docs/superpowers/plans/2026-04-22-workflow-ui-persistence-plan.md)

## 🤝 贡献

欢迎提交 Issue 和 PR！

## 📄 许可证

MIT License
