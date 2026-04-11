/**
 * ConfigLoader 单元测试
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConfigLoader } from '../../src/config-loader';
import { createMockLogger, testConfigs, createMockFs } from '../mocks';
import * as fs from 'fs';
import * as yaml from 'yaml';

// Mock fs 模块
vi.mock('fs', () => createMockFs());

describe('ConfigLoader', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let configLoader: ConfigLoader;
  const mockFs = vi.mocked(fs);

  beforeEach(() => {
    logger = createMockLogger();
    configLoader = new ConfigLoader('/test/agents.yaml', logger as any);
    mockFs._clearFiles();
  });

  describe('load', () => {
    it('should load valid configuration', async () => {
      mockFs._setFile('/test/agents.yaml', testConfigs.basic);

      const config = await configLoader.load();

      expect(config).toBeDefined();
      expect(config.agents).toHaveProperty('default');
      expect(config.agents).toHaveProperty('frontend');
      expect(config.plugin.default_agent).toBe('default');
      expect(logger.info).toHaveBeenCalledWith(
        'Configuration loaded successfully',
        expect.any(Object)
      );
    });

    it('should return default config when file does not exist', async () => {
      const config = await configLoader.load();

      expect(config).toBeDefined();
      expect(config.agents).toHaveProperty('default');
      expect(config.plugin.default_agent).toBe('default');
      expect(logger.warn).toHaveBeenCalledWith(
        'Configuration file not found, using default config',
        expect.any(Object)
      );
    });

    it('should throw error for invalid YAML', async () => {
      mockFs._setFile('/test/agents.yaml', 'invalid: yaml: content: [');

      await expect(configLoader.load()).rejects.toThrow('Failed to load configuration');
      expect(logger.error).toHaveBeenCalled();
    });

    it('should throw error when agents section is missing', async () => {
      mockFs._setFile('/test/agents.yaml', `
plugin:
  default_agent: test
`);

      await expect(configLoader.load()).rejects.toThrow('Configuration must have "agents" object');
    });

    it('should throw error when plugin section is missing', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  test:
    name: Test
    system_prompt: test
`);

      await expect(configLoader.load()).rejects.toThrow('Configuration must have "plugin" section');
    });

    it('should throw error when default_agent is missing', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  test:
    name: Test
    system_prompt: test
plugin:
  auto_detect: true
`);

      await expect(configLoader.load()).rejects.toThrow('Configuration must specify plugin.default_agent');
    });

    it('should throw error when agent name is missing', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  test:
    system_prompt: test
plugin:
  default_agent: test
`);

      await expect(configLoader.load()).rejects.toThrow('Agent "test" must have a name');
    });

    it('should throw error when agent system_prompt is missing', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  test:
    name: Test
plugin:
  default_agent: test
`);

      await expect(configLoader.load()).rejects.toThrow('Agent "test" must have a system_prompt');
    });

    it('should throw error when default agent does not exist', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  other:
    name: Other
    system_prompt: other
plugin:
  default_agent: nonexistent
`);

      await expect(configLoader.load()).rejects.toThrow('Default agent "nonexistent" not found');
    });
  });

  describe('inheritance', () => {
    it('should merge system_prompt from parent', async () => {
      mockFs._setFile('/test/agents.yaml', testConfigs.withInheritance);

      const config = await configLoader.load();

      expect(config.agents.specialist.system_prompt).toContain('你是专家');
      expect(config.agents.specialist.system_prompt).toContain('你是通用助手');
    });

    it('should merge skills from parent', async () => {
      mockFs._setFile('/test/agents.yaml', testConfigs.withInheritance);

      const config = await configLoader.load();

      expect(config.agents.specialist.skills).toContain('general');
      expect(config.agents.specialist.skills).toContain('specialized');
      expect(config.agents.specialist.skills).toHaveLength(2);
    });

    it('should throw error for circular inheritance', async () => {
      mockFs._setFile('/test/agents.yaml', testConfigs.withCircularInheritance);

      await expect(configLoader.load()).rejects.toThrow('Circular inheritance detected');
    });

    it('should throw error when parent agent does not exist', async () => {
      mockFs._setFile('/test/agents.yaml', `
agents:
  child:
    name: Child
    system_prompt: child
    inherit_from: nonexistent
plugin:
  default_agent: child
`);

      await expect(configLoader.load()).rejects.toThrow('inherits from non-existent agent');
    });
  });

  describe('reload', () => {
    it('should reload configuration', async () => {
      mockFs._setFile('/test/agents.yaml', testConfigs.basic);
      await configLoader.load();

      const newConfig = `
agents:
  updated:
    name: Updated
    system_prompt: updated
plugin:
  default_agent: updated
`;
      mockFs._setFile('/test/agents.yaml', newConfig);

      const config = await configLoader.reload();

      expect(config.agents).toHaveProperty('updated');
      expect(config.agents).not.toHaveProperty('default');
    });
  });
});