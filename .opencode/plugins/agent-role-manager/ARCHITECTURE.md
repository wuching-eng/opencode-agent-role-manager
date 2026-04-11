# Agent Role Manager Plugin v2.0 - 重构架构文档

## 架构概览

采用**分层架构**，将功能划分为独立的层次，便于维护和扩展。

```
┌─────────────────────────────────────────────────────────────┐
│                      Plugin Entry                           │
│                    (index.ts)                               │
└────────────────────────┬────────────────────────────────────┘
                         │
         ┌───────────────┼───────────────┐
         │               │               │
         ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│    Core      │ │    Agents    │ │    Tools     │
│    Layer     │ │    Layer     │ │    Layer     │
└──────┬───────┘ └──────┬───────┘ └──────┬───────┘
       │                │                │
       └────────────────┴────────────────┘
                          │
                          ▼
                   ┌──────────────┐
                   │   Prompts    │
                   │    Layer     │
                   └──────────────┘
```

## 目录结构

```
src/
├── core/                           # Core 层 - OpenCode 封装
│   ├── opencode-client.ts         # OpenCode SDK 类型安全封装
│   ├── session-manager.ts         # Session 生命周期管理
│   └── event-bus.ts               # 事件订阅/发布总线
├── agents/                         # Agents 层 - Agent 管理
│   └── agent-registry.ts          # Agent 注册和查询
├── tools/                          # Tools 层 - 工具系统
│   ├── base-tool.ts               # 工具基类
│   ├── tool-registry.ts           # 工具注册表
│   ├── index.ts                   # 工具导出
│   └── implementations/           # 工具实现
│       ├── spawn-subagent.tool.ts
│       ├── switch-agent.tool.ts
│       ├── get-current-agent.tool.ts
│       └── list-agents.tool.ts
├── prompts/                        # Prompts 层 - 提示词管理
│   └── prompt-injector.ts         # 提示词注入和模板渲染
└── utils/                          # Utils - 通用工具
    └── logger.ts                  # 日志记录器
```

## 各层职责

### 1. Core 层

负责与 OpenCode 平台的底层交互。

#### OpenCodeClient
```typescript
// 类型安全的 OpenCode SDK 封装
class OpenCodeClient {
  async getSession(sessionId: string): Promise<Session | null>
  async createSession(options: SessionCreateOptions): Promise<Session>
  async updateSession(sessionId: string, options: SessionUpdateOptions): Promise<Session>
  async prompt(sessionId: string, options: PromptOptions): Promise<void>
  async log(level: string, message: string, extra?: any): Promise<void>
}
```

#### SessionManager
```typescript
// Session 状态管理
class SessionManager {
  async getState(sessionId: string): Promise<SessionAgentState | null>
  async setState(sessionId: string, state: SessionAgentState): Promise<void>
  async getCurrentAgent(sessionId: string): Promise<string | null>
  async setCurrentAgent(sessionId: string, agentId: string, reason?: string): Promise<void>
  async createSubAgent(parentSessionId: string, title: string, metadata?: any): Promise<Session>
}
```

#### EventBus
```typescript
// 事件总线
class EventBus {
  on(event: EventName, handler: EventHandler): void
  off(event: EventName, handler: EventHandler): void
  emit(event: EventName, input: any, output: any): Promise<void>
  getHooks(): Record<EventName, EventHandler>
}
```

### 2. Agents 层

管理 Agent 角色定义和查询。

```typescript
class AgentRegistry {
  initialize(config: AgentConfig): void
  register(agent: AgentRole): void
  get(id: string): AgentRole | undefined
  has(id: string): boolean
  getAll(): AgentRole[]
  getBySkill(skill: string): AgentRole[]
}
```

### 3. Tools 层

实现所有可用的工具。

#### 基类
```typescript
abstract class BaseTool {
  abstract name: string
  abstract description: string
  abstract parameters: z.ZodTypeAny
  abstract execute(args: any, context: ToolContext): Promise<any>
}
```

#### 工具实现示例
```typescript
class SpawnSubAgentTool extends BaseTool {
  name = 'spawn_subagent'
  description = '启动一个 SubAgent 来执行特定任务'
  parameters = z.object({
    agent_role: z.string(),
    task_type: z.string().optional(),
    task_description: z.string().optional(),
    task_params: z.record(z.any()).optional(),
    inherit_role: z.boolean().optional()
  })
  
  async execute(args: any, context: ToolContext): Promise<any> {
    // 实现逻辑
  }
}
```

#### 工具注册表
```typescript
class ToolRegistry {
  register(tool: BaseTool): void
  registerMany(tools: BaseTool[]): void
  get(name: string): BaseTool | undefined
  getAll(): BaseTool[]
  getToolDefinitions(): Record<string, ToolDefinition>
}
```

### 4. Prompts 层

处理系统提示词注入和模板渲染。

```typescript
class PromptInjector {
  buildSystemPrompt(agent: AgentRole): string
  renderTemplate(template: string, params: Record<string, any>): string
  inject(context: any[], agent: AgentRole): any[]
  extractAgentSwitch(content: string): { agent: string; cleanedContent: string } | null
}
```

## 扩展指南

### 添加新 Agent 角色

1. 编辑 `.opencode/config/agents.json`：
```json
{
  "agents": {
    "my-new-agent": {
      "name": "我的新 Agent",
      "system_prompt": "你是...",
      "skills": ["skill1", "skill2"],
      "inherit_from": "default",
      "task_templates": {
        "my_template": "模板内容 {param}"
      }
    }
  }
}
```

2. 重启 OpenCode，Agent 自动加载。

### 添加新工具

1. 在 `src/tools/implementations/` 创建新工具：
```typescript
// my-tool.tool.ts
import { BaseTool, ToolContext } from '../base-tool'
import { z } from 'zod'

export class MyTool extends BaseTool {
  name = 'my_tool'
  description = '我的工具描述'
  parameters = z.object({
    param1: z.string()
  })
  
  constructor(/* 依赖注入 */) {
    super()
  }
  
  async execute(args: any, context: ToolContext): Promise<any> {
    // 工具逻辑
    return `执行结果: ${args.param1}`
  }
}
```

2. 在 `src/tools/index.ts` 导出：
```typescript
export { MyTool } from './implementations/my-tool.tool'
```

3. 在 `index.ts` 注册：
```typescript
import { MyTool } from './src/tools'

toolRegistry.register(new MyTool(/* 依赖 */))
```

### 添加新事件处理器

```typescript
eventBus.on('session:created', async (input, output) => {
  // 处理逻辑
})

eventBus.on('message:updated', async (input, output) => {
  // 处理逻辑
})

eventBus.on('custom:event', async (input, output) => {
  // 自定义事件
})
```

## 依赖注入

采用构造函数注入模式，便于测试和解耦。

```typescript
class SpawnSubAgentTool extends BaseTool {
  constructor(
    private sessionManager: SessionManager,
    private agentRegistry: AgentRegistry,
    private promptInjector: PromptInjector,
    private client: any,
    private logger: Logger
  ) {
    super()
  }
}
```

## 测试

各层可以独立测试：

```typescript
// 测试 Core 层
import { createOpenCodeClient } from './src/core/opencode-client'
const client = createOpenCodeClient(mockClient, mockLogger)

// 测试 Tools 层
import { ListAgentsTool } from './src/tools'
const tool = new ListAgentsTool(mockRegistry, mockLogger)
const result = await tool.execute({}, { sessionId: 'test' })
```

## 优势

1. **单一职责** - 每个类只做一件事
2. **可测试性** - 各层独立，易于单元测试
3. **可扩展性** - 添加新功能只需在对应层扩展
4. **可维护性** - 代码结构清晰，易于理解和修改
5. **复用性** - Core 层和 Utils 可被其他插件复用

## 配置示例

```json
{
  "agents": {
    "default": {
      "name": "通用助手",
      "system_prompt": "..."
    },
    "frontend-dev": {
      "name": "前端开发专家",
      "system_prompt": "...",
      "inherit_from": "default"
    },
    "backend-dev": {
      "name": "后端开发专家",
      "system_prompt": "...",
      "inherit_from": "default"
    }
  },
  "plugin": {
    "default_agent": "default",
    "subagent_auto_init": true
  }
}
```

## 下一步开发建议

1. **添加工作流引擎** - 在 Core 层之上添加工作流编排
2. **添加上下文管理器** - 管理复杂的跨 Session 上下文
3. **添加缓存层** - 优化频繁查询的性能
4. **添加权限控制** - 限制某些工具的使用权限
5. **添加指标收集** - 收集使用数据用于分析

---

**架构版本**: 2.0  
**最后更新**: 2026-04-11  
**状态**: ✅ 已重构，功能完整
