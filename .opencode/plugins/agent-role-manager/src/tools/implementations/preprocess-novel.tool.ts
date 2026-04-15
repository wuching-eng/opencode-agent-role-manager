/**
 * Preprocess Novel Tool
 * 将长篇小说按章节切分为多个 batch 文件，并生成 batch-manifest.json
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { Logger } from '../../logger';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';

export interface BatchManifest {
  input_file: string;
  batch_size: number;
  total_batches: number;
  current_batch: number;
  output_dir: string;
  batch_files: string[];
}

export class PreprocessNovelTool extends BaseTool {
  name = 'preprocess_novel';
  description = '将长篇小说按章节切分为多个 batch 文件，并生成 batch-manifest.json';
  parameters = z.object({
    input_file: z.string().describe('小说文本文件的绝对或相对路径'),
    output_dir: z.string().describe('batch 文件和 manifest 的输出目录'),
    batch_size: z.number().optional().describe('每批包含的章节数（默认 30）')
  });

  constructor(private logger: Logger) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const validated = this.validateArgs(args);
    const batchSize = validated.batch_size || 30;
    const inputFile = validated.input_file;
    const outputDir = validated.output_dir;

    this.logger.debug('Tool preprocess_novel called', { inputFile, outputDir, batchSize });

    try {
      // 确保输出目录存在
      if (!existsSync(outputDir)) {
        mkdirSync(outputDir, { recursive: true });
      }

      // 1. 检查 manifest 是否已存在（支持 resume）
      const manifestPath = join(outputDir, 'batch-manifest.json');
      if (existsSync(manifestPath)) {
        const existing = JSON.parse(readFileSync(manifestPath, 'utf-8')) as BatchManifest;
        if (existing.current_batch > 0) {
          return `检测到已有 manifest，当前进度 batch ${existing.current_batch}/${existing.total_batches}，跳过重新切分。`;
        }
      }

      // 2. 读取小说
      const content = readFileSync(inputFile, 'utf-8');

      // 3. 扫描章节边界
      const chapterRegex = /^第\d+章 /gm;
      const matches = Array.from(content.matchAll(chapterRegex));

      if (matches.length === 0) {
        return `错误：未能识别到任何章节标记（格式：第X章 ）。`;
      }

      // 4. 计算 batch 边界
      const totalBatches = Math.ceil(matches.length / batchSize);
      const batchFiles: string[] = [];

      for (let b = 0; b < totalBatches; b++) {
        const startIdx = b * batchSize;
        const endIdx = Math.min((b + 1) * batchSize, matches.length);
        const startPos = matches[startIdx].index || 0;
        const endPos = endIdx < matches.length ? (matches[endIdx].index || content.length) : content.length;
        const batchContent = content.slice(startPos, endPos);
        const batchFileName = `batch-${String(b).padStart(2, '0')}.txt`;
        const batchPath = join(outputDir, batchFileName);
        writeFileSync(batchPath, batchContent, 'utf-8');
        batchFiles.push(batchFileName);
      }

      // 5. 写入 manifest
      const manifest: BatchManifest = {
        input_file: inputFile,
        batch_size: batchSize,
        total_batches: totalBatches,
        current_batch: 0,
        output_dir: outputDir,
        batch_files: batchFiles
      };
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

      return `预处理完成。共识别 ${matches.length} 章，切分为 ${totalBatches} 个 batch。manifest: ${manifestPath}`;
    } catch (error) {
      this.logger.error('preprocess_novel failed', { error: (error as Error).message });
      return `预处理失败: ${(error as Error).message}`;
    }
  }
}
