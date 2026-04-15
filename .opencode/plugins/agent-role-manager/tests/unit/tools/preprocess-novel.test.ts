/**
 * PreprocessNovelTool Unit Tests
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PreprocessNovelTool } from '../../../src/tools/implementations/preprocess-novel.tool';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { createMockLogger } from '../../mocks';

const TEST_DIR = join(__dirname, '..', '..', 'tmp-preprocess');

function setupTestDir() {
  rmSync(TEST_DIR, { recursive: true, force: true });
  mkdirSync(TEST_DIR, { recursive: true });
}

function createNovelText(chapterCount: number): string {
  let text = '小说标题\n作者：测试\n\n';
  for (let i = 1; i <= chapterCount; i++) {
    text += `第${i}章 测试章节${i}\n这是第${i}章的内容。\n\n`;
  }
  return text;
}

describe('PreprocessNovelTool', () => {
  let tool: PreprocessNovelTool;

  beforeEach(() => {
    tool = new PreprocessNovelTool(createMockLogger());
    setupTestDir();
  });

  afterEach(() => {
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it('应将 100 章小说切分为 4 个 batch（batch_size=30）', async () => {
    const novelPath = join(TEST_DIR, 'novel.txt');
    writeFileSync(novelPath, createNovelText(100), 'utf-8');

    const result = await tool.execute({
      input_file: novelPath,
      output_dir: TEST_DIR,
      batch_size: 30
    }, { sessionId: 'test' });

    expect(result).toContain('100 章');
    expect(result).toContain('4 个 batch');
    expect(existsSync(join(TEST_DIR, 'batch-00.txt'))).toBe(true);
    expect(existsSync(join(TEST_DIR, 'batch-03.txt'))).toBe(true);
    expect(existsSync(join(TEST_DIR, 'batch-manifest.json'))).toBe(true);

    const manifest = JSON.parse(readFileSync(join(TEST_DIR, 'batch-manifest.json'), 'utf-8'));
    expect(manifest.total_batches).toBe(4);
    expect(manifest.batch_files.length).toBe(4);
    expect(manifest.current_batch).toBe(0);
  });

  it('最后一 batch 章节数不足时应正常处理', async () => {
    const novelPath = join(TEST_DIR, 'novel.txt');
    writeFileSync(novelPath, createNovelText(25), 'utf-8');

    await tool.execute({ input_file: novelPath, output_dir: TEST_DIR, batch_size: 10 }, { sessionId: 'test' });

    const manifest = JSON.parse(readFileSync(join(TEST_DIR, 'batch-manifest.json'), 'utf-8'));
    expect(manifest.total_batches).toBe(3);

    const batch2 = readFileSync(join(TEST_DIR, 'batch-02.txt'), 'utf-8');
    expect(batch2).toContain('第21章');
    expect(batch2).toContain('第25章');
  });

  it('manifest 已存在且 current_batch > 0 时应跳过重新切分', async () => {
    const novelPath = join(TEST_DIR, 'novel.txt');
    writeFileSync(novelPath, createNovelText(10), 'utf-8');

    // 先执行一次
    await tool.execute({ input_file: novelPath, output_dir: TEST_DIR, batch_size: 5 }, { sessionId: 'test' });

    // 修改 manifest 模拟已处理 1 batch
    const manifestPath = join(TEST_DIR, 'batch-manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    manifest.current_batch = 1;
    writeFileSync(manifestPath, JSON.stringify(manifest), 'utf-8');

    // 再次执行
    const result = await tool.execute({ input_file: novelPath, output_dir: TEST_DIR, batch_size: 5 }, { sessionId: 'test' });
    expect(result).toContain('跳过重新切分');
  });

  it('无章节标记时应返回错误', async () => {
    const novelPath = join(TEST_DIR, 'novel.txt');
    writeFileSync(novelPath, '这是一段没有章节标记的文本。', 'utf-8');

    const result = await tool.execute({ input_file: novelPath, output_dir: TEST_DIR }, { sessionId: 'test' });
    expect(result).toContain('错误');
    expect(result).toContain('未能识别');
  });
});
