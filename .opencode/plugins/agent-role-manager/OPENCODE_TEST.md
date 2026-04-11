# OpenCode 手动测试指南

## 重要：事件名称格式

OpenCode 使用冒号格式的事件名称：
- `session:created` (不是 `session.created`)
- `message:updated` (不是 `message.updated`)
- `session:deleted` (不是 `session.deleted`)

## 快速验证步骤

### 1. 检查文件结构
```bash
cd /home/wuching/project/test/.opencode/plugins/agent-role-manager
node verify-structure.js
```

### 2. 配置检查
确认以下文件存在且格式正确：
- `.opencode/config/agents.yaml` - Agent 角色配置
- `opencode.json` - OpenCode 配置
- `.opencode/plugins/agent-role-manager/index.ts` - 插件入口

### 3. 使用诊断模式
将 `index.ts` 替换为 `diagnostic.ts` 来查看详细日志：
```bash
cp index.ts index.ts.backup
cp diagnostic.ts index.ts
```

然后重新启动 OpenCode，查看控制台输出。

### 4. 启动 OpenCode 测试

在 OpenCode 中执行以下测试：

#### 测试 1: 插件加载
```
查看日志输出，应该显示：
"Agent Role Manager Plugin - Diagnostic Mode"
以及各个检查项的状态
```

#### 测试 2: Session 创建
创建一个新的对话，查看日志：
```
[DIAGNOSTIC] session:created triggered
  Input keys: [...]
  sessionId: xxx
```

如果看到这个输出，说明事件钩子工作正常。

#### 测试 3: 消息发送
发送一条消息，查看日志：
```
[DIAGNOSTIC] message:updated triggered
  sessionId: xxx
  message role: user
  message content: ...
```

#### 测试 4: Agent 切换
```
@frontend 帮我写一个 React 组件
```
预期结果：
- 日志显示 Agent 切换到 frontend
- 消息中移除了 @frontend 前缀
- 系统提示词包含前端开发相关内容

#### 测试 5: 工具调用
```
使用 list_agents 工具查看可用角色
```
预期结果：
- 返回所有配置的 Agent 列表
- 包括 default, frontend, backend, code-reviewer 等

#### 测试 6: SubAgent 启动
```
调用 spawn_subagent 工具：
{
  "agent_role": "code-reviewer",
  "task_description": "请审查这段代码"
}
```
预期结果：
- 成功创建 SubAgent
- SubAgent 收到任务提示词
- 日志显示任务已注入

#### 测试 7: 配置重载
修改 `.opencode/config/agents.yaml` 添加新角色，观察插件是否识别

## 常见问题

### 插件未加载
- 检查 `.opencode/plugins/` 目录结构
- 确认 `index.ts` 文件存在且格式正确
- 查看 OpenCode 日志中的错误信息
- 使用诊断模式查看详细日志

### 事件钩子未触发
- 确认使用冒号格式：`session:created` 而不是 `session.created`
- 查看诊断日志，确认钩子已注册
- 检查 OpenCode 版本是否支持这些事件

### 配置文件错误
- 使用 YAML 验证工具检查语法
- 确保所有必需的字段都存在
- 检查继承关系是否有循环

### 工具不可用
- 确认工具已正确注册在 `hooks.tool` 中
- 检查工具参数是否符合 Zod schema
- 查看日志中的工具调用记录

## 调试技巧

### 1. 查看日志
插件会将日志发送到 OpenCode 服务器，同时输出到控制台。

### 2. 使用诊断模式
替换为 diagnostic.ts 可以查看：
- 上下文信息
- 配置文件检查
- 客户端方法可用性
- 模块加载状态

### 3. 检查 Session 状态
```typescript
client.session.get({ path: { id: 'your-session-id' } })
```

### 4. 验证 Agent 状态
```typescript
get_current_agent 工具
```

### 5. 手动触发事件
- 创建新 Session 测试 `session:created`
- 发送消息测试 `message:updated`
- 关闭 Session 测试 `session:deleted`

## 从诊断模式恢复

测试完成后，恢复原始插件：
```bash
cp index.ts.backup index.ts
```

## 功能验证清单

- [ ] 插件成功加载无错误
- [ ] Session 创建时自动设置默认 Agent
- [ ] 消息发送时自动注入系统提示词
- [ ] @agent_name 指令可以切换 Agent
- [ ] switch_agent 工具可以切换 Agent
- [ ] list_agents 工具返回所有 Agent
- [ ] get_current_agent 返回当前 Agent 信息
- [ ] spawn_subagent 创建 SubAgent 并注入任务
- [ ] SubAgent 继承 Parent Agent 角色（默认）
- [ ] SubAgent 可以覆盖角色
- [ ] Session 删除时清理状态
- [ ] 错误处理正常工作

## 下一步

如果所有测试通过，插件就可以在实际项目中使用了！

记得将 diagnostic.ts 恢复为 index.ts。
