/**
 * PromptInjector 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PromptInjector } from '../../src/prompt-injector';
import { createMockLogger, testAgents } from '../mocks';

describe('PromptInjector', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let injector: PromptInjector;

  beforeEach(() => {
    logger = createMockLogger();
    injector = new PromptInjector(logger as any);
  });

  describe('buildSystemPrompt', () => {
    it('should build prompt from agent definition', () => {
      const prompt = injector.buildSystemPrompt(testAgents.default);

      expect(prompt).toContain('你是一个通用助手');
      expect(logger.debug).toHaveBeenCalledWith(
        'Building system prompt',
        expect.any(Object)
      );
    });

    it('should include skills when present', () => {
      const prompt = injector.buildSystemPrompt(testAgents.frontend);

      expect(prompt).toContain('## 技能');
      expect(prompt).toContain('react');
      expect(prompt).toContain('typescript');
    });

    it('should include task templates info when present', () => {
      const prompt = injector.buildSystemPrompt(testAgents.frontend);

      expect(prompt).toContain('## 可用任务模板');
      expect(prompt).toContain('create_component');
    });

    it('should handle agent without skills', () => {
      const agentWithoutSkills = {
        ...testAgents.default,
        skills: undefined
      };

      const prompt = injector.buildSystemPrompt(agentWithoutSkills);

      expect(prompt).not.toContain('## 技能');
    });
  });

  describe('renderTemplate', () => {
    it('should render template with variables', () => {
      const template = 'Hello, {name}! You have {count} messages.';
      const params = { name: 'Alice', count: 5 };

      const result = injector.renderTemplate(template, params);

      expect(result).toBe('Hello, Alice! You have 5 messages.');
    });

    it('should handle missing variables', () => {
      const template = 'Hello, {name}! You have {count} messages.';
      const params = { name: 'Alice' };

      const result = injector.renderTemplate(template, params);

      expect(result).toBe('Hello, Alice! You have {count} messages.');
      expect(logger.warn).toHaveBeenCalledWith(
        'Template has unmatched variables',
        expect.any(Object)
      );
    });

    it('should handle empty params', () => {
      const template = 'Hello, {name}!';

      const result = injector.renderTemplate(template, {});

      expect(result).toBe('Hello, {name}!');
    });

    it('should convert non-string values to string', () => {
      const template = 'Count: {count}, Active: {active}';
      const params = { count: 42, active: true };

      const result = injector.renderTemplate(template, params);

      expect(result).toBe('Count: 42, Active: true');
    });
  });

  describe('inject', () => {
    it('should inject system prompt at beginning', () => {
      const context: any[] = [
        { role: 'user', content: 'Hello' }
      ];

      const result = injector.inject(context, testAgents.default);

      expect(result).toHaveLength(2);
      expect(result[0].role).toBe('system');
      expect(result[0].content).toContain('你是一个通用助手');
      expect(result[1].role).toBe('user');
    });

    it('should replace existing system prompt', () => {
      const context: any[] = [
        { role: 'system', content: 'Old system prompt' },
        { role: 'user', content: 'Hello' }
      ];

      const result = injector.inject(context, testAgents.frontend);

      expect(result).toHaveLength(2);
      expect(result[0].role).toBe('system');
      expect(result[0].content).toContain('前端开发专家');
      expect(result[0].content).not.toContain('Old system prompt');
    });

    it('should handle empty context', () => {
      const context: any[] = [];

      const result = injector.inject(context, testAgents.default);

      expect(result).toHaveLength(1);
      expect(result[0].role).toBe('system');
    });
  });

  describe('extractAgentSwitch', () => {
    it('should extract agent switch command', () => {
      const content = '@frontend-dev Implement a component';

      const result = injector.extractAgentSwitch(content);

      expect(result).toEqual({
        agent: 'frontend-dev',
        cleanedContent: 'Implement a component'
      });
    });

    it('should handle command at start only', () => {
      const content = 'Please @frontend-dev help me';

      const result = injector.extractAgentSwitch(content);

      expect(result).toBeNull();
    });

    it('should handle command with underscores', () => {
      const content = '@code_reviewer Review this code';

      const result = injector.extractAgentSwitch(content);

      expect(result?.agent).toBe('code_reviewer');
    });

    it('should handle command with hyphens', () => {
      const content = '@frontend-dev Create UI';

      const result = injector.extractAgentSwitch(content);

      expect(result?.agent).toBe('frontend-dev');
    });

    it('should return null when no command', () => {
      const content = 'Just a normal message';

      const result = injector.extractAgentSwitch(content);

      expect(result).toBeNull();
    });

    it('should handle command only', () => {
      const content = '@frontend-dev';

      const result = injector.extractAgentSwitch(content);

      expect(result).toEqual({
        agent: 'frontend-dev',
        cleanedContent: ''
      });
    });

    it('should trim cleaned content', () => {
      const content = '@frontend-dev   Multiple   spaces   ';

      const result = injector.extractAgentSwitch(content);

      expect(result?.cleanedContent).toBe('Multiple   spaces');
    });
  });
});