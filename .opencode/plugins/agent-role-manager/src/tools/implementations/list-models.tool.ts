/**
 * List Models Tool
 * 列出当前可用的 AI 模型及其提供商信息
 */

import { z } from 'zod';
import { BaseTool, ToolContext } from '../base-tool';
import { Logger } from '../../logger';

export class ListModelsTool extends BaseTool {
  name = 'list_models';
  description = '列出当前可用的 AI 模型及其提供商信息（如 provider、capabilities、cost 等）';
  parameters = z.object({
    provider: z.string().optional().describe('按 provider ID 过滤（如 anthropic、openai）'),
    verbose: z.boolean().optional().describe('是否显示详细元数据（默认 false）')
  });

  constructor(
    private client: any,
    private logger: Logger
  ) {
    super();
  }

  async execute(args: any, context: ToolContext): Promise<string> {
    const providerFilter = (args.provider || '').toLowerCase();
    const verbose = args.verbose || false;

    this.logger.debug('Tool list_models called', { providerFilter, verbose });

    try {
      if (!this.client?.config?.providers) {
        return '错误: OpenCode 客户端不支持 config.providers 接口';
      }

      const result = await this.client.config.providers();
      const providers = result.data?.providers || [];

      if (providers.length === 0) {
        return '当前没有配置任何模型提供商。请运行 `/connect` 或配置 API key。';
      }

      const lines: string[] = [];
      let totalModels = 0;

      for (const provider of providers) {
        const providerId = provider.id || 'unknown';
        if (providerFilter && providerId.toLowerCase() !== providerFilter) {
          continue;
        }

        const models = provider.models || {};
        const modelEntries = Object.entries(models);
        if (modelEntries.length === 0) {
          continue;
        }

        totalModels += modelEntries.length;
        lines.push(`\n【Provider: ${providerId}】${provider.name || ''} (${modelEntries.length} 个模型)`);
        lines.push('-'.repeat(60));

        for (const [modelId, model] of modelEntries) {
          const m = model as any;
          const name = m.name || modelId;
          const capabilities: string[] = [];
          if (m.capabilities?.toolcall) capabilities.push('tool-call');
          if (m.capabilities?.reasoning) capabilities.push('reasoning');
          if (m.capabilities?.attachment) capabilities.push('attachment');
          if (m.capabilities?.input?.image) capabilities.push('vision');

          const status = m.status || 'active';
          const statusEmoji = status === 'deprecated' ? '⚠️' : status === 'alpha' ? '🧪' : status === 'beta' ? '🔹' : '✅';

          lines.push(`  • ${modelId}`);
          lines.push(`    名称: ${name}`);
          lines.push(`    能力: ${capabilities.length > 0 ? capabilities.join(', ') : 'text'}`);
          lines.push(`    状态: ${statusEmoji} ${status}`);

          if (verbose) {
            const costIn = m.cost?.input;
            const costOut = m.cost?.output;
            const contextLimit = m.limit?.context;
            const outputLimit = m.limit?.output;
            if (costIn !== undefined && costOut !== undefined) {
              lines.push(`    价格: $${costIn}/1K in, $${costOut}/1K out`);
            }
            if (contextLimit) {
              lines.push(`    上下文: ${contextLimit.toLocaleString()} tokens`);
            }
            if (outputLimit) {
              lines.push(`    最大输出: ${outputLimit.toLocaleString()} tokens`);
            }
          }
        }
      }

      if (totalModels === 0) {
        return providerFilter
          ? `未找到 provider "${args.provider}" 的模型。请检查 provider ID 是否正确。`
          : '当前没有可用的模型。';
      }

      const header = `可用模型列表（共 ${totalModels} 个）${providerFilter ? ` - 过滤: ${args.provider}` : ''}`;
      return header + '\n' + lines.join('\n');
    } catch (error) {
      this.logger.error('list_models failed', { error: (error as Error).message });
      return `获取模型列表失败: ${(error as Error).message}`;
    }
  }
}
