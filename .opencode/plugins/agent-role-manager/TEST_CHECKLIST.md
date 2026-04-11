# Agent Role Manager 测试清单

本文档记录每次修改后需要执行的测试项目，确保插件稳定性和正确性。

## 快速检查（每次代码修改后必做）

### 1. 插件加载测试
```bash
opencode run "测试" --print-logs 2>&1 | grep -E "(Plugin Ready|ERROR|error)"
```
**期望输出**: 包含 "Plugin Ready!"，无 ERROR

### 2. 诊断工具测试
```bash
opencode run "使用 agent_role_diagnostic 工具" 2>&1 | tail -5
```
**期望输出**: 显示 Agent 数量和列表

### 3. 工具注册测试
```bash
opencode run "调用 list_agents 工具" 2>&1 | grep -E "(list_agents|available|个)"
```
**期望输出**: 显示 5 个可用 Agent

---

## 功能测试（每周/每次发布前）

### 1. Spawn SubAgent 工具
```bash
opencode run "使用 spawn_subagent 工具启动 frontend-dev Agent 创建组件"
```
**验证点**:
- [ ] SubAgent 成功启动
- [ ] 正确显示 Agent 角色名称
- [ ] 任务描述被正确传递

### 2. Switch Agent 工具
```bash
opencode run "调用 switch_agent 切换到 backend-dev，然后调用 get_current_agent"
```
**验证点**:
- [ ] Agent 切换成功
- [ ] get_current_agent 返回正确的 Agent 信息

### 3. List Agents 工具
```bash
opencode run "列出所有 Agent 角色"
```
**验证点**:
- [ ] 显示 5 个 Agent
- [ ] 正确显示技能数量
- [ ] 标记有模板的 Agent

### 4. Agent 切换指令（@agent）
```bash
opencode run "@frontend-dev 创建一个 Button 组件"
```
**验证点**:
- [ ] 识别 @agent 指令
- [ ] 自动切换到指定 Agent
- [ ] 清理指令内容

---

## 回归测试（每次重构后必做）

### 1. 导入路径检查
```bash
# 检查所有 TypeScript 文件的导入
find src -name "*.ts" -exec grep -l "from '" {} \; | xargs grep "from '\./" | grep -v "node_modules"
```
**验证点**:
- [ ] 没有指向不存在目录的导入（如 `../../agents/` 应改为 `../../`）
- [ ] 所有相对路径正确

### 2. TypeScript 编译检查
```bash
cd /home/wuching/project/test/.opencode/plugins/agent-role-manager
npx tsc --noEmit 2>&1 | head -20
```
**验证点**:
- [ ] 无编译错误
- [ ] 类型导出正确（使用 `export type`）

### 3. 文件重复检查
```bash
find . -name "*.ts" | sort | uniq -d
```
**验证点**:
- [ ] 没有重复文件名（如 `tools.ts` 和 `tools/index.ts`）

### 4. 导出检查
```bash
grep -r "export {" src/ | grep -v "export type"
```
**验证点**:
- [ ] 类型导出使用 `export type`
- [ ] 值导出使用 `export`

---

## 单元测试（CI/CD 自动运行）

### 安装依赖（使用清华镜像源）
```bash
cd /home/wuching/project/test/.opencode/plugins/agent-role-manager/tests

# 方法一：临时使用清华镜像
npm install --registry=https://registry.npmmirror.com

# 方法二：设置全局镜像（推荐）
npm config set registry https://registry.npmmirror.com
npm install

# 恢复官方镜像（如果需要）
npm config set registry https://registry.npmjs.org/
```

### 运行所有测试
```bash
npm test
```

### 测试覆盖率要求
- Core 层: ≥ 90%
- Tools 层: ≥ 85%
- Agents 层: ≥ 80%

---

## 性能测试（每月）

### 1. 插件启动时间
```bash
time opencode run "test" 2>&1 | grep "Plugin Ready"
```
**期望**: < 3 秒

### 2. 工具响应时间
```bash
time opencode run "调用 list_agents" 2>&1 | tail -1
```
**期望**: < 1 秒

---

## 问题排查指南

### 症状: 插件无法加载
**检查**:
1. 查看错误日志中的具体错误信息
2. 检查导入路径是否正确
3. 检查是否有重复文件
4. 检查类型导出是否使用 `export type`

### 症状: 工具未注册
**检查**:
1. 确认 index.ts 中正确导入并注册了工具
2. 检查 tool-registry.ts 是否正确导出
3. 确认工具类名拼写正确

### 症状: Agent 未找到
**检查**:
1. 检查 agents.json 配置是否正确加载
2. 确认 Agent ID 拼写一致
3. 检查 agent-registry.ts 的初始化

---

## 检查清单模板

每次提交前勾选：

- [ ] 代码修改完成
- [ ] 通过快速检查（3项）
- [ ] 通过功能测试（相关项）
- [ ] 通过回归测试（4项）
- [ ] 更新 CHANGELOG
- [ ] 测试文档已更新（如需要）

---

*最后更新: 2026-04-11*
