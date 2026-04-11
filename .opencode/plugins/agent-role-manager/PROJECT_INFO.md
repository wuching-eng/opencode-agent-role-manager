# Agent Role Manager Plugin

一个功能强大的 OpenCode 插件，用于管理多 Agent 角色协作、任务分配和工作流编排。

## 项目信息

**项目名称**: Agent Role Manager Plugin  
**版本**: 2.0  
**架构**: 分层架构（Core → Agents → Tools → Prompts）  
**最后更新**: 2026-04-11  
**状态**: ✅ 生产就绪

## 功能特性

### 核心功能

- **多 Agent 角色管理**: 支持定义多个专业 Agent（前端开发、后端开发、测试、架构师等）
- **角色自动切换**: 通过 `@agent_name` 指令快速切换 Agent
- **系统提示词注入**: 自动为每个 Session 注入对应角色的系统提示词
- **SubAgent 启动**: 支持启动子 Agent 执行特定任务
- **任务模板系统**: 预定义任务模板，支持变量替换
- **角色继承**: 支持 Agent 角色继承和覆盖
- **事件驱动**: 完整的事件生命周期管理

### 工作流支持

- **并行开发**: 前端和后端可以同时进行
- **质量检查**: 代码审查和测试阶段确保质量
- **迭代修复**: 发现问题可以打回重新开发
- **可追溯性**: 所有操作都有日志记录

## 快速开始

### 安装

插件已配置在项目中，无需额外安装。

### 配置

配置文件位置: `.opencode/config/agents.json`

```json
{
  "agents": {
    "default": {
      "name": "通用助手",
      "system_prompt": "你是一个专业的编程助手...",
      "skills": ["general"]
    },
    "frontend-dev": {
      "name": "前端开发专家",
      "system_prompt": "你是前端开发专家...",
      "skills": ["react", "vue", "typescript", "css", "html"],
      "inherit_from": "default",
      "task_templates": {
        "create_component": "创建组件：{name}，类型：{type}"
      }
    }
  },
  "plugin": {
    "default_agent": "default",
    "subagent_auto_init": true
  }
}
```

### 基本使用

#### 1. 查看所有 Agent
```bash
opencode run "列出所有可用的 Agent 角色"
```

#### 2. 切换 Agent
```bash
opencode run "@frontend-dev 帮我创建一个 React 组件"
```

#### 3. 启动 SubAgent
```bash
opencode run "使用 spawn_subagent 工具启动前端开发，任务：实现登录页面"
```

#### 4. 获取当前 Agent
```bash
opencode run "获取当前 Agent 信息"
```

## 架构设计

### 分层架构

```
┌─────────────────────────────────────────┐
│              Plugin Entry               │
└──────────────────┬──────────────────────┘
                   │
    ┌──────────────┼──────────────┐
    │              │              │
    ▼              ▼              ▼
┌───────┐    ┌─────────┐   ┌─────────┐
│ Core  │    │ Agents  │   │ Tools   │
│ Layer │    │ Layer   │   │ Layer   │
└───┬───┘    └────┬────┘   └────┬────┘
    │             │             │
    └─────────────┴─────────────┘
                  │
                  ▼
           ┌───────────┐
           │  Prompts  │
           │   Layer   │
           └───────────┘
```

### 目录结构

```
.opencode/plugins/agent-role-manager/
├── index.ts                    # 主入口
├── ARCHITECTURE.md             # 架构文档
├── WORKFLOW_DEMO.md            # 工作流演示
├── README.md                   # 使用文档
├── src/
│   ├── core/                   # Core 层
│   │   ├── opencode-client.ts # SDK 封装
│   │   ├── session-manager.ts # Session 管理
│   │   └── event-bus.ts       # 事件总线
│   ├── agents/                 # Agents 层
│   │   └── agent-registry.ts  # Agent 注册表
│   ├── tools/                  # Tools 层
│   │   ├── base-tool.ts       # 工具基类
│   │   ├── tool-registry.ts   # 工具注册表
│   │   └── implementations/   # 工具实现
│   └── prompts/                # Prompts 层
│       └── prompt-injector.ts # 提示词注入
└── tests/                      # 测试目录
    ├── unit/                   # 单元测试
    ├── integration/            # 集成测试
    └── e2e/                    # 端到端测试
```

## 可用工具

| 工具名称 | 描述 | 参数 |
|---------|------|------|
| `spawn_subagent` | 启动 SubAgent | `agent_role`, `task_type`, `task_description` |
| `switch_agent` | 切换当前 Agent | `agent`, `reason` |
| `get_current_agent` | 获取当前 Agent 信息 | 无 |
| `list_agents` | 列出所有 Agent | 无 |

## Agent 角色

| Agent ID | 名称 | 技能 | 用途 |
|---------|------|------|------|
| `default` | 通用助手 | general | 基础编程帮助 |
| `frontend-dev` | 前端开发专家 | react, vue, ts, css | 前端开发 |
| `backend-dev` | 后端开发专家 | python, nodejs, sql | 后端开发 |
| `code-reviewer` | 代码审查专家 | security, performance | 代码审查 |
| `test-expert` | 测试专家 | testing, jest, pytest | 质量保证 |

## 工作流示例

### 场景：静态网站开发

```
架构师规划需求
       │
       ├───────────────┬───────────────┐
       │               │               │
       ▼               ▼               ▼
   前端开发        后端开发         代码审查
   (并行)          (并行)          (可选)
       │               │               │
       └───────┬───────┘               │
               │                       │
               ▼                       │
           测试验收 ◄──────────────────┘
               │
       ┌───────┴───────┐
       │               │
       ▼               ▼
   测试通过         测试失败
       │               │
       │         ┌─────┴─────┐
       │         │           │
       │         ▼           ▼
       │    前端修复    后端修复
       │         │           │
       │         └─────┬─────┘
       │               │
       └───────────────┘
                       │
                       ▼
                 项目交付
```

### 实际命令

```bash
# 1. 架构师规划
opencode run "作为架构师，为静态网站项目分配任务：前端、后端、测试"

# 2. 启动前端开发
opencode run "使用 spawn_subagent，agent_role=frontend-dev，开发网站前端"

# 3. 启动后端开发（并行）
opencode run "使用 spawn_subagent，agent_role=backend-dev，实现 API 接口"

# 4. 测试验收
opencode run "使用 spawn_subagent，agent_role=test-expert，执行全面测试"

# 5. 如有问题，打回修复
opencode run "测试发现问题：Safari 兼容性。打回前端修复。"
```

## 测试

### 运行测试

```bash
# 进入测试目录
cd .opencode/plugins/agent-role-manager/tests

# 安装依赖
npm install

# 运行所有测试
npm test

# 运行单元测试
npx vitest run unit/

# 运行集成测试
npx vitest run integration/

# 生成覆盖率报告
npm run test:coverage
```

### 测试覆盖

- **单元测试**: 86 个测试用例（ConfigLoader, AgentRegistry, SessionStore 等）
- **集成测试**: 21 个测试用例（模块间交互）
- **端到端测试**: 6 个测试场景（完整工作流）
- **OpenCode 集成测试**: 10 个测试用例

## 扩展开发

### 添加新 Agent

编辑 `.opencode/config/agents.json`：

```json
{
  "agents": {
    "my-agent": {
      "name": "我的 Agent",
      "system_prompt": "你是...",
      "skills": ["skill1", "skill2"],
      "task_templates": {
        "my_task": "任务模板 {param}"
      }
    }
  }
}
```

### 添加新工具

1. 创建工具文件 `src/tools/implementations/my-tool.tool.ts`：

```typescript
import { BaseTool, ToolContext } from '../base-tool'
import { z } from 'zod'

export class MyTool extends BaseTool {
  name = 'my_tool'
  description = '我的工具'
  parameters = z.object({
    param: z.string()
  })
  
  async execute(args: any, context: ToolContext): Promise<string> {
    return `结果: ${args.param}`
  }
}
```

2. 在 `index.ts` 中注册：

```typescript
import { MyTool } from './src/tools'
toolRegistry.register(new MyTool())
```

## 配置项

### opencode.json

```json
{
  "plugin": [
    "./.opencode/plugins/agent-role-manager/index.ts"
  ],
  "model": "opencode/minimax-m2.5-free"
}
```

### agents.json

| 字段 | 类型 | 描述 |
|------|------|------|
| `name` | string | Agent 显示名称 |
| `system_prompt` | string | 系统提示词 |
| `skills` | string[] | 技能标签 |
| `inherit_from` | string | 继承的父角色 |
| `task_templates` | object | 任务模板 |

## 故障排除

### 插件未加载
- 检查 `.opencode/plugins/agent-role-manager/index.ts` 是否存在
- 查看 OpenCode 日志输出

### 工具不可用
- 确认配置文件中定义了 Agent
- 检查工具参数格式

### Agent 切换失败
- 确认 Agent ID 拼写正确
- 查看可用 Agent 列表

## 贡献指南

1. Fork 项目
2. 创建功能分支
3. 编写代码和测试
4. 提交 Pull Request

## 许可证

MIT

## 作者

- 主要开发: AI Assistant
- 架构设计: AI Assistant
- 测试: AI Assistant

## 更新日志

### v2.0 (2026-04-11)
- ✅ 重构为分层架构
- ✅ 添加完整的工具系统
- ✅ 优化事件处理
- ✅ 增加诊断功能
- ✅ 完善文档

### v1.0 (2026-04-11)
- 🎉 初始版本
- ✅ 基础 Agent 管理
- ✅ SubAgent 支持
- ✅ 任务模板系统

---

**文档版本**: 2.0  
**最后更新**: 2026-04-11  
**状态**: ✅ 完整文档
