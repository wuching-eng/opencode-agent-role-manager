# Agent Role Manager 测试文档 v2.0

## 测试结构

```
tests/
├── unit/                          # 单元测试
│   ├── core.test.ts              # Core 层测试（新架构）
│   ├── tools.test.ts             # Tools 层测试（新架构）
│   ├── tools-legacy.test.ts      # Tools 测试（旧架构 - 兼容）
│   ├── config-loader.test.ts     # 配置加载器测试
│   ├── agent-registry.test.ts    # Agent 注册表测试
│   ├── session-store.test.ts     # Session 存储测试
│   ├── prompt-injector.test.ts   # 提示词注入器测试
│   ├── subagent-launcher.test.ts # SubAgent 启动器测试
│   └── event-handlers.test.ts    # 事件处理器测试
├── integration/                   # 集成测试
│   ├── integration.test.ts       # 旧架构集成测试
│   └── refactored-integration.test.ts  # 新架构集成测试
├── e2e/                          # 端到端测试
│   ├── scenarios.test.ts         # 旧架构场景测试
│   └── workflow.test.ts          # 新架构工作流测试
├── mocks/                        # Mock 工具
│   └── index.ts                  # Mock 工厂
├── fixtures/                     # 测试数据
├── vitest.config.ts              # Vitest 配置
├── package.json                  # 测试依赖
└── README.md                     # 本文档
```

## 运行测试

### 安装依赖

```bash
cd .opencode/plugins/agent-role-manager/tests
npm install
```

### 运行所有测试

```bash
npm test
```

### 运行特定测试

```bash
# Core 层测试
npm run test:core

# Tools 层测试
npm run test:tools

# 集成测试
npm run test:integration

# 端到端测试
npm run test:e2e

# 重构后的新架构测试
npm run test:refactored

# 旧架构测试（兼容）
npm run test:legacy
```

### 运行单个测试文件

```bash
npx vitest unit/core.test.ts
npx vitest unit/tools.test.ts
npx vitest integration/refactored-integration.test.ts
npx vitest e2e/workflow.test.ts
```

### 生成覆盖率报告

```bash
npm run test:coverage
```

### 打开 UI 界面

```bash
npm run test:ui
```

### 监视模式

```bash
npm run test:watch
```

## 测试覆盖

### 新架构测试覆盖

#### Core 层 (core.test.ts)

| 组件 | 测试点数 | 关键测试 |
|------|---------|---------|
| OpenCodeClient | 5 | SDK 封装、Session 操作、错误处理 |
| SessionManager | 7 | 状态管理、Agent 切换、历史记录 |
| EventBus | 6 | 事件注册、触发、多处理器、错误恢复 |

**Core 层总计：18 个测试用例**

#### Tools 层 (tools.test.ts)

| 工具 | 测试点数 | 关键测试 |
|------|---------|---------|
| ListAgentsTool | 4 | 列出 Agent、技能统计、模板标识 |
| GetCurrentAgentTool | 3 | 获取当前 Agent、错误处理 |
| SwitchAgentTool | 5 | 切换 Agent、参数验证、历史记录 |
| SpawnSubAgentTool | 6 | 启动 SubAgent、模板渲染、继承 |

**Tools 层总计：18 个测试用例**

#### 集成测试 (refactored-integration.test.ts)

- Core + Agents 集成
- 事件系统集成
- Agent 切换流程
- SubAgent 创建流程
- 复杂工作流
- 错误恢复

**集成测试总计：15 个测试用例**

#### E2E 测试 (workflow.test.ts)

- 静态网站开发工作流
- 迭代修复流程
- 多 Agent 协作
- 并发 SubAgent 创建
- 复杂任务模板

**E2E 测试总计：10 个测试用例**

### 旧架构测试覆盖（保留兼容）

| 模块 | 测试点数 | 关键测试 |
|------|---------|---------|
| ConfigLoader | 12 | 配置加载、验证、继承、循环检测 |
| AgentRegistry | 14 | 注册、查询、继承解析 |
| SessionStore | 13 | 状态读写、历史记录、任务标记 |
| PromptInjector | 12 | 提示词构建、模板渲染、指令提取 |
| SubAgentLauncher | 11 | 启动流程、任务准备、错误处理 |
| Tools | 12 | 4个工具的执行和错误处理 |
| EventHandlers | 12 | 事件处理、Agent切换、提示词注入 |

**旧架构总计：86 个单元测试用例**

### 总测试统计

| 类型 | 新架构 | 旧架构 | 总计 |
|------|--------|--------|------|
| 单元测试 | 36 | 86 | 122 |
| 集成测试 | 15 | 21 | 36 |
| E2E 测试 | 10 | 6 | 16 |
| **总计** | **61** | **113** | **174** |

## 测试规范

### 命名规范

- 测试文件：`*.test.ts`
- 测试套件：`describe('[模块名]', () => {})`
- 测试用例：`it('should [预期行为]', async () => {})`

### Mock 规范

- 所有外部依赖（OpenCode SDK、文件系统）使用 Mock
- Mock 数据在 `mocks/index.ts` 中统一定义
- 每个测试用例独立初始化 Mock，避免污染

### 断言规范

- 使用 Vitest 的 `expect()` 断言
- 异步操作使用 `await` 和 `async`
- 错误测试使用 `rejects.toThrow()`

### 日志规范

- 测试中验证日志调用
- 检查关键操作的日志记录
- 验证错误日志在异常时生成

## 示例测试

### Core 层测试

```typescript
// tests/unit/core.test.ts
import { describe, it, expect } from 'vitest';
import { createOpenCodeClient } from '../../src/core/opencode-client';
import { createMockClient, createMockLogger } from '../mocks';

describe('OpenCodeClient', () => {
  it('should create session', async () => {
    const mockClient = createMockClient();
    const logger = createMockLogger();
    const client = createOpenCodeClient(mockClient, logger);
    
    const session = await client.createSession({ title: 'Test' });
    expect(session.id).toBeDefined();
  });
});
```

### Tools 层测试

```typescript
// tests/unit/tools.test.ts
import { describe, it, expect } from 'vitest';
import { ListAgentsTool } from '../../src/tools';

describe('ListAgentsTool', () => {
  it('should list all agents', async () => {
    const tool = new ListAgentsTool(agentRegistry, logger);
    const result = await tool.execute({}, { sessionId: 'test' });
    expect(result).toContain('default');
    expect(result).toContain('frontend');
  });
});
```

### E2E 工作流测试

```typescript
// tests/e2e/workflow.test.ts
describe('Static Website Development', () => {
  it('should complete full workflow', async () => {
    // Phase 1: Architect
    const architectSession = await createSession(...);
    
    // Phase 2: Frontend (parallel)
    const frontendResult = await spawnSubAgent({ agent_role: 'frontend', ... });
    
    // Phase 3: Backend (parallel)
    const backendResult = await spawnSubAgent({ agent_role: 'backend', ... });
    
    // Phase 4: Testing
    const testResult = await spawnSubAgent({ agent_role: 'tester', ... });
    
    // Verify
    expect(frontendResult).toContain('SubAgent 已启动');
    expect(backendResult).toContain('SubAgent 已启动');
  });
});
```

## 持续集成

建议的 CI 配置：

```yaml
# .github/workflows/test.yml
name: Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
      - run: cd .opencode/plugins/agent-role-manager/tests && npm install
      - run: cd .opencode/plugins/agent-role-manager/tests && npm run test:refactored
      - run: cd .opencode/plugins/agent-role-manager/tests && npm run test:coverage
```

## 添加新测试

1. 确定测试类型（unit/integration/e2e）
2. 在对应目录创建 `*.test.ts` 文件
3. 使用 `describe` 和 `it` 定义测试套件和用例
4. 使用 Mock 工具创建测试数据
5. 运行测试验证：`npx vitest your-test-file.test.ts`
6. 确保所有测试通过后再提交

## 更新日志

### v2.0 (2026-04-11)

- ✅ 添加 Core 层测试
- ✅ 添加新架构 Tools 测试
- ✅ 添加重构后集成测试
- ✅ 添加工作流 E2E 测试
- ✅ 更新测试脚本
- ✅ 保留旧架构测试（兼容）
- ✅ 总测试用例达到 174 个

### v1.0 (2026-04-11)

- 🎉 初始版本
- ✅ 基础单元测试（86个）
- ✅ 集成测试（21个）
- ✅ E2E 测试（6个）

---

**测试版本**: 2.0  
**最后更新**: 2026-04-11  
**状态**: ✅ 完整测试覆盖
