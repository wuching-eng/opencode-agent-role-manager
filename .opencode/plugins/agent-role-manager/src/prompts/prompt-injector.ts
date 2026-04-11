/**
 * 提示词注入器模块
 * 将系统提示词注入到消息上下文中
 */

import { AgentRole } from '../types';
import { Logger } from '../logger';

export class PromptInjector {
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * 构建系统提示词
   */
  buildSystemPrompt(agent: AgentRole): string {
    this.logger.debug('Building system prompt', { agent: agent.id });

    let prompt = agent.system_prompt;

    // 添加技能信息
    if (agent.skills && agent.skills.length > 0) {
      prompt += `\n\n## 技能\n你的专业技能包括：${agent.skills.join('、')}`;
    }

    // 添加任务模板信息（可选，让 Agent 知道有哪些预定义任务）
    if (agent.task_templates && Object.keys(agent.task_templates).length > 0) {
      prompt += `\n\n## 可用任务模板\n你可以执行以下类型的任务：`;
      for (const [name, template] of Object.entries(agent.task_templates)) {
        // 只显示模板名称，不显示完整内容
        prompt += `\n- ${name}`;
      }
    }

    return prompt;
  }

  /**
   * 渲染任务模板
   */
  renderTemplate(template: string, params: Record<string, any>): string {
    this.logger.debug('Rendering template', { paramKeys: Object.keys(params) });

    let rendered = template;

    // 替换模板变量 {variable_name}
    for (const [key, value] of Object.entries(params)) {
      const placeholder = `{${key}}`;
      rendered = rendered.split(placeholder).join(String(value));
    }

    // 检查是否有未替换的变量
    const unmatched = rendered.match(/\{[a-zA-Z_]+\}/g);
    if (unmatched) {
      this.logger.warn('Template has unmatched variables', { unmatched });
    }

    return rendered;
  }

  /**
   * 注入系统提示词到上下文
   */
  inject(context: any[], agent: AgentRole): any[] {
    this.logger.debug('Injecting system prompt', { agent: agent.id });

    // 构建系统提示词
    const systemPrompt = this.buildSystemPrompt(agent);

    // 查找是否已有系统消息
    const systemIndex = context.findIndex(msg => msg.role === 'system');

    if (systemIndex >= 0) {
      // 替换现有的系统消息
      context[systemIndex] = {
        role: 'system',
        content: systemPrompt
      };
      this.logger.debug('Replaced existing system prompt');
    } else {
      // 在开头插入系统消息
      context.unshift({
        role: 'system',
        content: systemPrompt
      });
      this.logger.debug('Inserted new system prompt at beginning');
    }

    return context;
  }

  /**
   * 从消息中提取 Agent 切换指令
   * 支持格式：@agent_name 或 @agent-name
   */
  extractAgentSwitch(content: string): { agent: string; cleanedContent: string } | null {
    const match = content.match(/^@([a-zA-Z0-9_-]+)\s*/);
    if (match) {
      const agent = match[1];
      const cleanedContent = content.replace(match[0], '').trim();
      this.logger.debug('Extracted agent switch', { agent });
      return { agent, cleanedContent };
    }
    return null;
  }
}

/**
 * 创建提示词注入器
 */
export function createPromptInjector(logger: Logger): PromptInjector {
  return new PromptInjector(logger);
}
