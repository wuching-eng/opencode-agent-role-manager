/**
 * 项目配置测试
 * 验证项目配置正确，包括 npm 镜像设置
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

describe('Project Configuration', () => {
  const testsDir = join(__dirname, '..');
  const pluginDir = join(__dirname, '../..');

  describe('NPM Configuration', () => {
    it('should have .npmrc file for China mirror', () => {
      const npmrcPath = join(testsDir, '.npmrc');
      const hasNpmrc = existsSync(npmrcPath);
      
      // 记录状态，但不强制要求（因为可以全局设置）
      if (hasNpmrc) {
        const content = readFileSync(npmrcPath, 'utf-8');
        const hasMirror = content.includes('registry=') && 
                         (content.includes('npmmirror') || 
                          content.includes('taobao') ||
                          content.includes('tencent') ||
                          content.includes('huawei'));
        expect(hasMirror).toBe(true);
      } else {
        // 如果没有 .npmrc，至少应该有说明文档
        const checklistPath = join(pluginDir, 'TEST_CHECKLIST.md');
        expect(existsSync(checklistPath)).toBe(true);
      }
    });

    it('should have valid package.json', () => {
      const packagePath = join(testsDir, 'package.json');
      expect(existsSync(packagePath)).toBe(true);
      
      const content = readFileSync(packagePath, 'utf-8');
      const pkg = JSON.parse(content);
      
      expect(pkg.name).toBeDefined();
      expect(pkg.scripts).toBeDefined();
      expect(pkg.scripts.test).toBeDefined();
      expect(pkg.devDependencies).toBeDefined();
      expect(pkg.devDependencies.vitest).toBeDefined();
    });

    it('should have vitest configuration', () => {
      const vitestConfigPath = join(testsDir, 'vitest.config.ts');
      const vitestConfigPath2 = join(testsDir, 'vitest.config.js');
      
      const hasConfig = existsSync(vitestConfigPath) || existsSync(vitestConfigPath2);
      expect(hasConfig).toBe(true);
    });
  });

  describe('Plugin Configuration', () => {
    it('should have valid opencode.json', () => {
      const configPath = join(__dirname, '../../../../opencode.json');
      
      if (existsSync(configPath)) {
        const content = readFileSync(configPath, 'utf-8');
        const config = JSON.parse(content);
        
        expect(config.plugin).toBeDefined();
        expect(Array.isArray(config.plugin)).toBe(true);
        
        // 检查是否包含我们的插件
        const hasOurPlugin = config.plugin.some((p: string) => 
          p.includes('agent-role-manager')
        );
        expect(hasOurPlugin).toBe(true);
      }
    });

    it('should have valid agents.json', () => {
      const configPath = join(pluginDir, 'config/agents.json');
      expect(existsSync(configPath)).toBe(true);
      
      const content = readFileSync(configPath, 'utf-8');
      const config = JSON.parse(content);
      
      expect(config.agents).toBeDefined();
      expect(Object.keys(config.agents).length).toBeGreaterThan(0);
      
      // 验证每个 agent 的结构
      for (const [id, agent] of Object.entries(config.agents)) {
        const agentData = agent as any;
        expect(agentData.name).toBeDefined();
        expect(agentData.system_prompt).toBeDefined();
        expect(Array.isArray(agentData.skills)).toBe(true);
      }
    });
  });

  describe('Documentation', () => {
    it('should have TEST_CHECKLIST.md', () => {
      const checklistPath = join(pluginDir, 'TEST_CHECKLIST.md');
      expect(existsSync(checklistPath)).toBe(true);
      
      const content = readFileSync(checklistPath, 'utf-8');
      expect(content).toContain('测试清单');
      expect(content).toContain('npm install');
    });

    it('should have README.md', () => {
      const readmePath = join(pluginDir, 'README.md');
      expect(existsSync(readmePath)).toBe(true);
    });

    it('should have PROJECT_INFO.md', () => {
      const infoPath = join(pluginDir, 'PROJECT_INFO.md');
      expect(existsSync(infoPath)).toBe(true);
    });
  });
});
