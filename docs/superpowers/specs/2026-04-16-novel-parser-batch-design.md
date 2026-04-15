# 通用小说层级解析系统（循环分批版）— 设计文档

**日期：** 2026-04-16  
**目标：** 支持解析百万字级长篇小说（如 297 万字《斗罗大陆》），通过循环分批机制逐批处理章节  
**方案：** 方案 A — 循环分批处理  
**模型：** MiniMax Coding Plan / MiniMax-M2.7

---

## 1. 概述

采用 **循环分批（Loop + Batch）** 架构，将全书按固定章节数切分为多个 batch，利用现有 `WorkflowLoop` 机制让 `chapter_parser` 节点循环执行，直到所有 batch 处理完毕，再进入 `volume_integrator` 和 `global_fusion` 阶段。

```
preprocessor ──► chapter_parser ──► batch_gate ──┬─[MORE_BATCHES]─► (loop back)
                                                 └─[ALL_DONE]────► volume_integrator ──► global_fusion
```

### 分批策略

- **batch_size**：默认 30 章/批（可通过 `context.batch_size` 调整）
- **总批次数**：全书 687 章 → 约 23 批
- **单批处理时间**：约 40-60 秒（含 LLM 解析）
- **预计总耗时**：约 15-25 分钟（chapter_parser 循环 23 次）

### 核心优势

1. **零 executor 改造**：完全复用现有的 `WorkflowLoop` 和同步顺序执行引擎
2. **状态可恢复**：每批处理完成后状态自动落盘，可 `pause/resume`
3. **增量追加**：`chapter_parser` 每批将结果追加到 `01-chapter-parsed.json`，避免单文件过大导致内存问题
4. **上下文可控**：每批文本限制在约 8-15 万字（30 章 × 平均 4000 字），适配 MiniMax-M2.7 的 204K 上下文

---

## 2. 核心组件

### 2.1 预处理器（Novel Preprocessor）

新增一个 **预处理脚本/工具节点**，负责在 workflow 启动前完成小说切分。

**输入：**
- `input_file`: 小说文本路径（如 `example/novel-parser/douluo.txt`）
- `output_dir`: 输出目录
- `batch_size`: 每批章节数（默认 30）

**输出：**
- `batch-manifest.json`：批次清单文件
- `batch-00.txt` ~ `batch-NN.txt`：每批文本文件

**章节识别规则：**
小说章节使用 `第X章 ` 格式标记（X 为数字），预处理器通过正则匹配 `^第\d+章 ` 来定位章节边界。

**预处理流程：**
1. 读取小说全文
2. 正则扫描所有 `第X章 ` 标记位置
3. 按 `batch_size` 分组，生成 batch 文件
4. 若最后一组不足 `batch_size`，正常输出
5. 生成 `batch-manifest.json`

### 2.2 batch-manifest.json 格式

```json
{
  "input_file": "example/novel-parser/douluo.txt",
  "batch_size": 30,
  "total_batches": 23,
  "current_batch": 0,
  "output_dir": "example/novel-parser",
  "batch_files": [
    "batch-00.txt",
    "batch-01.txt",
    "..."
  ]
}
```

### 2.3 循环增量解析逻辑

`chapter_parser` 节点每次执行时：
1. 读取 `batch-manifest.json`
2. 获取 `current_batch` 索引对应的 `batch-XX.txt`
3. 解析该 batch 中的所有章节，提取实体
4. 将结果**追加**写入 `01-chapter-parsed.json`
   - 若文件已存在，读取已有 `chapters` 数组，append 新章节，再写回
   - 若不存在，新建文件
5. `current_batch += 1`
6. 更新 `batch-manifest.json` 的 `current_batch`
7. 回复摘要（包含 `"已处理 batch X/Y"`）

---

## 3. 工作流定义

Workflow ID: `novel-parser-batch`

```json
{
  "id": "novel-parser-batch",
  "name": "通用小说层级解析（分批循环）",
  "description": "支持百万字长篇小说的循环分批解析",
  "version": "2.0",
  "nodes": [
    {
      "id": "preprocessor",
      "agent": "default",
      "action": "preprocess",
      "description": "预处理器任务：\n1. 读取用户通过 context 传入的 `input_file`（小说路径）和 `output_dir`。\n2. 将小说按 `batch_size`（默认30章）切分为多个 batch 文件。\n3. 章节边界通过正则 `^第\\d+章 ` 识别。\n4. 生成 batch-manifest.json 记录总批次和当前进度（current_batch=0）。\n5. 若小说文件不存在，报告错误并停止。\n6. batch 文件命名格式：batch-00.txt, batch-01.txt, ...\n"
    },
    {
      "id": "chapter_parser",
      "agent": "novel-chapter-parser",
      "action": "parse_batch",
      "dependencies": ["preprocessor"],
      "description": "批次章节解析任务：\n1. 读取 `output_dir/batch-manifest.json`。\n2. 获取 `current_batch` 对应的 `batch-XX.txt` 文件。\n3. 解析该 batch 中的所有章节，提取人物、地点、物品、事件。\n4. 将解析结果追加到 `output_dir/01-chapter-parsed.json`。\n5. `current_batch += 1`，更新 manifest。\n6. 输出摘要，包含 `已处理 batch X/Y` 字样。\n\nJSON Schema 与之前一致。"
    },
    {
      "id": "batch_gate",
      "agent": "default",
      "action": "check_progress",
      "dependencies": ["chapter_parser"],
      "description": "批次进度检查任务：\n1. 读取 `output_dir/batch-manifest.json`。\n2. 若 `current_batch < total_batches`，严格回复 `STATUS: MORE_BATCHES_REMAINING`（全大写）。\n3. 若 `current_batch >= total_batches`，严格回复 `STATUS: ALL_BATCHES_DONE`（全大写）。\n4. 不要输出任何其他内容。"
    },
    {
      "id": "volume_integrator",
      "agent": "novel-volume-integrator",
      "action": "integrate_volume",
      "dependencies": ["batch_gate"],
      "description": "读取 `output_dir/01-chapter-parsed.json`（此时已包含全书所有章节）。\n基于所有章节解析结果，整合出卷级别的结构化信息并保存为 `output_dir/02-volume-integrated.json`。"
    },
    {
      "id": "global_fusion",
      "agent": "novel-global-fusion",
      "action": "fuse_global",
      "dependencies": ["volume_integrator"],
      "description": "读取 `output_dir/02-volume-integrated.json`。\n生成最终的全局世界观、时间线、人物弧光和可复用实体库，保存为 `output_dir/03-global-fusion.json`。"
    }
  ],
  "loops": [
    {
      "gateNode": "batch_gate",
      "resetNodes": ["chapter_parser"],
      "maxIterations": 50,
      "failureKeywords": ["MORE_BATCHES_REMAINING"]
    }
  ]
}
```

### 循环执行流程说明

1. **第一次迭代**：
   - preprocessor 完成 → chapter_parser 处理 batch-00 → batch_gate 检查 `current_batch=1 < 23` → 回复 `MORE_BATCHES_REMAINING`
   - `loops` 命中关键词，重置 `chapter_parser` 为 `pending`
   - 执行顺序跳回 `chapter_parser`

2. **第 N 次迭代**：
   - chapter_parser 处理 batch-(N-1) → batch_gate 检查 → 若还有 batch 则继续 loop

3. **最后一次迭代**：
   - chapter_parser 处理 batch-22 → batch_gate 检查 `current_batch=23 >= 23` → 回复 `ALL_BATCHES_DONE`
   - `loops` **未命中**，继续执行 `volume_integrator` → `global_fusion`

---

## 4. JSON Schema 规范

### 4.1 Layer 1: `01-chapter-parsed.json`

与之前设计完全一致。不同之处在于 `chapters` 数组会逐批增长，最终包含全书所有章节。

```json
{
  "chapters": [
    {
      "chapter_number": 1,
      "title": "斗罗大陆，异界唐三（一）",
      "summary": "...",
      "entities": { "characters": [...], "locations": [...], "items": [...], "events": [...] }
    }
  ]
}
```

### 4.2 Layer 2: `02-volume-integrated.json`

与之前设计一致。

### 4.3 Layer 3: `03-global-fusion.json`

与之前设计一致。

---

## 5. 实现路径

### 需要新建/修改的模块

| 模块 | 文件 | 说明 |
|------|------|------|
| **预处理器脚本** | `src/workflow/preprocessor.ts` | 小说切分、manifest 生成 |
| **工作流定义** | `.opencode/workflows/novel-parser-batch.json` | 循环分批 workflow |
| **WorkflowExecutor** | `src/workflow/workflow-executor.ts` | 可能需要支持 gate node 正确触发 reset（已支持，需验证） |
| **RunWorkflowTool** | `src/tools/implementations/run-workflow.tool.ts` | 可能需要增强 context 传递（已支持） |
| **单元测试** | `tests/unit/workflow/preprocessor.test.ts` | 预处理器测试 |
| **功能测试** | `tests/e2e/novel-parser-batch.e2e.ts` | 端到端测试（可选） |

### 预处理器实现细节

```typescript
// src/workflow/preprocessor.ts
export interface BatchManifest {
  input_file: string;
  batch_size: number;
  total_batches: number;
  current_batch: number;
  output_dir: string;
  batch_files: string[];
}

export class NovelPreprocessor {
  preprocess(inputFile: string, outputDir: string, batchSize: number): BatchManifest {
    // 1. 读取小说
    // 2. 正则匹配章节
    // 3. 按 batchSize 切分
    // 4. 写入 batch-XX.txt
    // 5. 写入 manifest
  }
}
```

**关键边界条件：**
- 小说文件不存在 → 抛出 `FileNotFoundError`
- 未能识别任何章节 → 抛出 `NoChaptersFoundError`
- 最后一 batch 章节数 < batchSize → 正常处理
- manifest 已存在且 `current_batch > 0` → **不重新切分**，直接读取现有 manifest（支持 resume）

---

## 6. 错误处理与恢复

### 6.1 预处理器失败
- 若 `input_file` 不存在，workflow 在 `preprocessor` 节点失败，状态为 `failed`
- 若小说没有识别到任何章节标记，节点失败

### 6.2 chapter_parser 失败
- 若某批解析失败（如 LLM 超时、JSON 生成失败），该 batch 可标记为失败
- **恢复策略**：人工修复后，将 `current_batch` 回退 1，重新 `run_workflow(instance_id=xxx)`

### 6.3 pause/resume 支持
- 由于 `WorkflowExecutor` 是同步执行，可以在任意 batch 完成后手动 `pause`
- Resume 时，`preprocessor` 检测到 manifest 已存在且 `current_batch > 0`，直接复用，不重新切分

---

## 7. 测试策略

### 7.1 单元测试（`preprocessor.test.ts`）

| 测试用例 | 期望结果 |
|----------|----------|
| 正常切分 100 章，batch_size=30 | total_batches=4，batch_files 长度为 4 |
| 最后一 batch 不足 30 章 | 正常写入，内容正确 |
| 空小说文件 | 抛出 `NoChaptersFoundError` |
| manifest 已存在且 current_batch=5 | 不重新切分，直接返回现有 manifest |
| 特殊章节标题（如 "第1001章 "） | 正确识别 |

### 7.2 工作流引擎测试（`workflow-executor.test.ts`）

| 测试用例 | 期望结果 |
|----------|----------|
| gate node 返回 `MORE_BATCHES_REMAINING` | `chapter_parser` 被重置为 `pending`，循环继续 |
| gate node 返回 `ALL_BATCHES_DONE` | 循环结束，继续执行后续节点 |
| maxIterations 达到上限 | 停止循环，可能标记为完成或失败 |

### 7.3 功能测试（端到端）

在 `example/novel-parser/douluo.txt` 上运行完整工作流：
1. 验证 `batch-manifest.json` 生成正确
2. 验证 `batch-00.txt` ~ `batch-22.txt` 存在且总章节数 = 687
3. 验证循环执行 23 次后 `current_batch == total_batches`
4. 验证 `01-chapter-parsed.json` 包含 687 个章节
5. 验证 `02-volume-integrated.json` 和 `03-global-fusion.json` 正常生成

---

## 8. 运行命令

```bash
# 启动完整解析（全书，30章/批）
opencode run "run_workflow({ name: 'novel-parser-batch', context: { input_file: 'example/novel-parser/douluo.txt', output_dir: 'example/novel-parser', batch_size: 30 } })"
```

---

## 9. 后续扩展

| 阶段 | 改进点 |
|------|--------|
| 阶段 2 | 预处理器改为按 token 数（而非章节数）动态分批，更好利用上下文窗口 |
| 阶段 3 | 将 `volume_integrator` 也改为分批循环，避免最终 JSON 过大时 LLM 处理困难 |
| 阶段 4 | Executor 支持异步并行，多个 batch 同时解析 |
| 阶段 5 | 结果持久化到 SQLite/向量数据库，支持语义检索 |
