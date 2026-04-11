# 快速修复指南

## 问题：插件已加载但不起作用

### 原因
OpenCode 使用的事件名称格式是 `session:created`（冒号），而不是 `session.created`（点号）。

### 修复步骤

#### 步骤 1: 确认事件名称格式
检查你的插件返回的钩子是否使用冒号格式：

```typescript
// ✅ 正确的格式
return {
  'session:created': async (input, output) => { ... },
  'message:updated': async (input, output) => { ... },
  'session:deleted': async (input, output) => { ... },
}

// ❌ 错误的格式
return {
  'session.created': async (input, output) => { ... },
  'message.updated': async (input, output) => { ... },
  'session.deleted': async (input, output) => { ... },
}
```

#### 步骤 2: 查看日志
在 OpenCode 中查看控制台输出，应该能看到：
```
[INFO] [AgentRolePlugin] Agent Role Manager Plugin initializing
[INFO] [AgentRolePlugin] Registering hooks and tools...
[DEBUG] [AgentRolePlugin] HOOK TRIGGERED: session:created
```

如果没有看到这些日志，说明：
1. 插件没有正确加载
2. 事件名称格式不对

#### 步骤 3: 使用诊断模式
临时替换为诊断版本来查看详细信息：

```bash
cd .opencode/plugins/agent-role-manager
cp index.ts index.ts.backup
cp diagnostic.ts index.ts
```

然后重启 OpenCode，查看详细的诊断输出。

#### 步骤 4: 测试单个事件
创建一个测试对话，观察日志输出：

1. 创建新对话 -> 应该触发 `session:created`
2. 发送消息 -> 应该触发 `message:updated`
3. 关闭对话 -> 应该触发 `session:deleted`

### 常见错误

#### 错误 1: 事件名称使用点号
```typescript
// 错误
'session.created': handler

// 正确
'session:created': handler
```

#### 错误 2: 工具没有返回正确格式
```typescript
// 错误
return { result: 'success' }

// 正确
return { success: true, message: '...' }
```

#### 错误 3: 异步处理没有 await
```typescript
// 错误
'session:created': (input, output) => {
  someAsyncFunction()  // 忘记 await
}

// 正确
'session:created': async (input, output) => {
  await someAsyncFunction()
}
```

### 验证修复

修复后，在 OpenCode 中测试：

1. 发送：`@frontend 测试`
2. 查看日志，确认：
   - `[HOOK TRIGGERED: message:updated]`
   - Agent 切换到 frontend
   - 消息前缀被移除

3. 使用工具：`list_agents`
4. 确认返回所有 Agent 列表

### 恢复

测试完成后，如果需要恢复原始版本：
```bash
cp index.ts.backup index.ts
```

## 调试技巧

### 1. 添加更多日志
在 index.ts 中添加更多 console.log：
```typescript
console.log('[DEBUG] Hook registered:', hookName)
console.log('[DEBUG] Input received:', input)
console.log('[DEBUG] Output modified:', output)
```

### 2. 检查 OpenCode 版本
确保 OpenCode 版本支持插件系统。

### 3. 查看 OpenCode 日志
在 OpenCode 中打开开发者工具（如果有的话）查看详细日志。

## 联系支持

如果仍然无法工作：
1. 复制完整的日志输出
2. 检查 opencode.json 配置
3. 确认插件目录结构正确
