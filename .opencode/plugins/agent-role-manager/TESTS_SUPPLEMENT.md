# 补充的单元测试文档

本文档记录为解决"为什么之前的测试没测试出来"问题而补充的单元测试。

## 问题分析

之前的测试未能发现以下问题：

1. **导入路径错误**: 重构后 `src/agents/` 和 `src/utils/` 目录被合并到 `src/`，但导入路径未更新
2. **类型导出错误**: TypeScript 类型应该使用 `export type` 导出
3. **重复文件**: 存在 `src/tools.ts` 和 `src/tools/index.ts` 冲突
4. **运行时错误**: 仅在 opencode 实际加载插件时才会暴露

## 补充的测试文件

### 1. regression.test.ts - 回归测试
**位置**: `tests/unit/regression.test.ts`

**功能**:
- 检查文件结构完整性
- 验证导入路径指向的目录/文件存在
- 检查是否有重复文件名
- 验证 TypeScript 导出语法
- 检查插件入口点配置

**关键测试**:
```typescript
// 检查重复文件（如 tools.ts 和 tools/index.ts）
const duplicates = Array.from(files.entries())
  .filter(([name, paths]) => paths.length > 1);
expect(dangerousDuplicates).toHaveLength(0);

// 验证导入路径存在
const exists = existsSync(resolvedPath + '.ts') || 
              existsSync(resolvedPath + '/index.ts');

// 检查旧路径模式
const oldPathPatterns = [
  /from ['"]\.\.\/agents\/agent-registry['"]/,
  /from ['"]\.\.\/utils\/logger['"]/
];
```

### 2. imports.test.ts - 模块导入/导出验证
**位置**: `tests/unit/imports.test.ts`

**功能**:
- 动态导入所有模块验证无语法错误
- 验证 Core/Agents/Tools/Prompts 各层可以正确导入
- 验证插件可以初始化并注册所有工具
- 检查循环依赖

**关键测试**:
```typescript
// 验证所有工具类可以导入
const module = await import('../../src/tools');
expect(module.SpawnSubAgentTool).toBeDefined();
expect(module.SwitchAgentTool).toBeDefined();
// ... 其他工具

// 验证插件可以初始化
const result = await AgentRolePlugin(mockCtx);
expect(result.tool).toBeDefined();
expect(tools.spawn_subagent).toBeDefined();
```

### 3. config.test.ts - 项目配置测试
**位置**: `tests/unit/config.test.ts`

**功能**:
- 验证 npm 配置（包括镜像源）
- 检查 package.json 有效性
- 验证 vitest 配置存在
- 检查 opencode.json 和 agents.json
- 验证文档文件存在

**关键测试**:
```typescript
// 检查 .npmrc 文件
const hasMirror = content.includes('registry=') && 
                 (content.includes('npmmirror') || 
                  content.includes('taobao'));

// 验证 agents.json 结构
expect(Object.keys(config.agents).length).toBeGreaterThan(0);
for (const [id, agent] of Object.entries(config.agents)) {
  expect(agentData.name).toBeDefined();
  expect(agentData.system_prompt).toBeDefined();
}
```

## 测试清单更新

已更新 `TEST_CHECKLIST.md`，添加以下内容：

### 依赖安装（国内网络环境）
```bash
# 使用清华镜像源
npm install --registry=https://registry.npmmirror.com

# 或在 tests 目录创建 .npmrc 文件
echo "registry=https://registry.npmmirror.com" > .npmrc
npm install
```

### 回归测试清单
- [ ] 导入路径检查
- [ ] TypeScript 编译检查  
- [ ] 文件重复检查
- [ ] 导出检查

## 使用说明

### 运行补充的测试

```bash
cd /home/wuching/project/test/.opencode/plugins/agent-role-manager/tests

# 使用国内镜像安装依赖
npm install --registry=https://registry.npmmirror.com

# 运行回归测试
npm run test:unit -- tests/unit/regression.test.ts

# 运行导入测试
npm run test:unit -- tests/unit/imports.test.ts

# 运行配置测试
npm run test:unit -- tests/unit/config.test.ts

# 运行所有测试
npm test
```

### 在 CI/CD 中使用

```yaml
# .github/workflows/test.yml 示例
steps:
  - uses: actions/checkout@v2
  
  - name: Setup Node.js
    uses: actions/setup-node@v2
    with:
      node-version: '20'
      
  - name: Install dependencies (China mirror)
    run: |
      cd tests
      npm install --registry=https://registry.npmmirror.com
      
  - name: Run regression tests
    run: |
      cd tests
      npm run test:unit -- tests/unit/regression.test.ts
      
  - name: Run import validation
    run: |
      cd tests
      npm run test:unit -- tests/unit/imports.test.ts
```

## 新增的文件

1. `tests/unit/regression.test.ts` - 回归测试
2. `tests/unit/imports.test.ts` - 导入/导出验证
3. `tests/unit/config.test.ts` - 配置测试
4. `tests/.npmrc` - 淘宝镜像配置
5. `src/core/index.ts` - Core 层统一导出
6. `TEST_CHECKLIST.md` - 测试清单文档（已更新）

## 预防措施

### 1. 重构时检查清单
每次重构前运行：
```bash
# 检查是否有重复文件
find src -name "*.ts" -type f | sort | uniq -d

# 检查导入路径
find src -name "*.ts" -exec grep -l "from '\.\." {} \; | head -20

# 运行回归测试
npm run test:unit -- tests/unit/regression.test.ts
```

### 2. 提交前检查
在 `TEST_CHECKLIST.md` 中添加：
```markdown
- [ ] 通过回归测试（regression.test.ts）
- [ ] 通过导入测试（imports.test.ts）
- [ ] 所有导入路径正确
```

### 3. 代码审查检查点
代码审查时必须检查：
- 新添加的导入路径是否正确
- 是否有重复文件名
- 类型导出是否使用 `export type`
- 是否添加了对应的单元测试

## 总结

通过这次补充，现在有了：

1. **早期检测**: 单元测试可以在开发阶段发现导入/路径问题
2. **自动化**: 回归测试可以在 CI/CD 中自动运行
3. **文档化**: 测试清单提供了清晰的检查步骤
4. **国内友好**: 配置了淘宝镜像源，解决 npm 安装慢的问题

下次重构前，只需运行：
```bash
npm run test:unit -- tests/unit/regression.test.ts
```

即可在开发阶段发现导入路径等问题，避免等到实际运行 opencode 时才发现。

---

*创建时间: 2026-04-11*
*相关文件: TEST_CHECKLIST.md, regression.test.ts, imports.test.ts, config.test.ts*
