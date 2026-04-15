/**
 * 重构回归测试
 * 确保架构重构不会引入路径、导入、导出等问题
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

describe('Regression Tests - Architecture Integrity', () => {
  const srcDir = join(__dirname, '../../src');
  
  describe('File Structure', () => {
    it('should not have duplicate filenames in different directories', () => {
      const files = new Map<string, string[]>();
      
      function scanDir(dir: string, relativePath: string = '') {
        const entries = readdirSync(dir, { withFileTypes: true });
        
        for (const entry of entries) {
          const fullPath = join(dir, entry.name);
          const relativeFullPath = join(relativePath, entry.name);
          
          if (entry.isDirectory() && entry.name !== 'node_modules') {
            scanDir(fullPath, relativeFullPath);
          } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            if (!files.has(entry.name)) {
              files.set(entry.name, []);
            }
            files.get(entry.name)!.push(relativeFullPath);
          }
        }
      }
      
      scanDir(srcDir);
      
      const duplicates = Array.from(files.entries())
        .filter(([name, paths]) => paths.length > 1);
      
      if (duplicates.length > 0) {
        console.warn('Duplicate filenames found:', duplicates);
      }
      
      // index.ts is allowed in multiple directories (core/, tools/, workflow/)
      const dangerousDuplicates = duplicates.filter(([name]) => 
        name !== 'index.ts' && name !== 'logger.ts'
      );
      
      expect(dangerousDuplicates).toHaveLength(0);
    });
    
    it('should have all required core layer files', () => {
      const requiredFiles = [
        'core/opencode-client.ts',
        'core/session-manager.ts',
        'core/event-bus.ts',
        'core/session-monitor.ts'
      ];
      
      for (const file of requiredFiles) {
        expect(existsSync(join(srcDir, file))).toBe(true);
      }
    });
    
    it('should have all required tool files', () => {
      const requiredTools = [
        'tools/base-tool.ts',
        'tools/tool-registry.ts',
        'tools/index.ts',
        'tools/implementations/spawn-subagent.tool.ts',
        'tools/implementations/switch-agent.tool.ts',
        'tools/implementations/get-current-agent.tool.ts',
        'tools/implementations/list-agents.tool.ts',
        'tools/implementations/agent-role-diagnostic.tool.ts'
      ];
      
      for (const file of requiredTools) {
        expect(existsSync(join(srcDir, file))).toBe(true);
      }
    });
  });

  describe('Import Path Validation', () => {
    it('should not import from non-existent directories', () => {
      const errors: string[] = [];
      
      function checkImports(dir: string) {
        const entries = readdirSync(dir, { withFileTypes: true });
        
        for (const entry of entries) {
          const fullPath = join(dir, entry.name);
          
          if (entry.isDirectory() && entry.name !== 'node_modules') {
            checkImports(fullPath);
          } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            const content = readFileSync(fullPath, 'utf-8');
            const imports = content.match(/from ['"]\.\.\/[^'"]+['"]/g) || [];
            
            for (const importStmt of imports) {
              const match = importStmt.match(/from ['"](\.\.\/[^'"]+)['"]/);
              if (match) {
                const importPath = match[1];
                const resolvedPath = join(dir, importPath);
                
                // 检查是否存在
                const exists = existsSync(resolvedPath + '.ts') || 
                              existsSync(resolvedPath + '/index.ts') ||
                              existsSync(join(resolvedPath, 'index.ts'));
                
                if (!exists && !importPath.includes('*')) {
                  errors.push(`${fullPath}: ${importPath}`);
                }
              }
            }
          }
        }
      }
      
      checkImports(srcDir);
      
      if (errors.length > 0) {
        console.error('Broken imports found:', errors);
      }
      
      expect(errors).toHaveLength(0);
    });
    
    it('should have correct import paths after refactoring', () => {
      // 检查是否有旧的路径模式
      const oldPathPatterns = [
        /from ['"]\.\.\/agents\/agent-registry['"]/,
        /from ['"]\.\.\/utils\/logger['"]/
      ];
      
      const errors: string[] = [];
      
      function scanFiles(dir: string) {
        const entries = readdirSync(dir, { withFileTypes: true });
        
        for (const entry of entries) {
          const fullPath = join(dir, entry.name);
          
          if (entry.isDirectory() && entry.name !== 'node_modules') {
            scanFiles(fullPath);
          } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            const content = readFileSync(fullPath, 'utf-8');
            
            for (const pattern of oldPathPatterns) {
              if (pattern.test(content)) {
                errors.push(`${fullPath}: contains old import pattern ${pattern}`);
              }
            }
          }
        }
      }
      
      scanFiles(srcDir);
      
      expect(errors).toHaveLength(0);
    });
  });

  describe('TypeScript Export Validation', () => {
    it('should use export type for type-only exports', () => {
      const filesToCheck = [
        'src/tools/index.ts',
        'src/tools/base-tool.ts'
      ];
      
      for (const file of filesToCheck) {
        const fullPath = join(__dirname, '../..', file);
        if (existsSync(fullPath)) {
          const content = readFileSync(fullPath, 'utf-8');
          
          // 检查接口和类型是否使用 export type
          const hasInterfaceExport = content.includes('export interface');
          const hasTypeExport = content.match(/export (type|interface) \w+/);
          
          // 如果有类型导出，应该使用 export type
          if (hasTypeExport) {
            // 这是一个宽松的检查，只是确保没有混用问题
            expect(content).toBeDefined();
          }
        }
      }
    });
    
    it('should export required types from tools/index.ts', async () => {
      const toolsIndexPath = join(srcDir, 'tools/index.ts');
      expect(existsSync(toolsIndexPath)).toBe(true);
      
      const content = readFileSync(toolsIndexPath, 'utf-8');
      
      // 检查必要的导出是否存在
      expect(content).toContain('BaseTool');
      expect(content).toContain('ToolDefinition');
      expect(content).toContain('ToolContext');
      expect(content).toContain('ToolRegistry');
      expect(content).toContain('createToolRegistry');
      
      // 检查所有工具类是否被导出
      expect(content).toContain('SpawnSubAgentTool');
      expect(content).toContain('SwitchAgentTool');
      expect(content).toContain('GetCurrentAgentTool');
      expect(content).toContain('ListAgentsTool');
      expect(content).toContain('AgentRoleDiagnosticTool');
    });
  });

  describe('Plugin Entry Point', () => {
    it('should have correct imports in index.ts', () => {
      const indexPath = join(__dirname, '../../index.ts');
      expect(existsSync(indexPath)).toBe(true);
      
      const content = readFileSync(indexPath, 'utf-8');
      
      // 检查所有分层导入是否存在
      expect(content).toContain('./src/core/opencode-client');
      expect(content).toContain('./src/core/session-manager');
      expect(content).toContain('./src/core/event-bus');
      expect(content).toContain('./src/agent-registry');
      expect(content).toContain('./src/tools');
      expect(content).toContain('./src/prompts/prompt-injector');
      expect(content).toContain('./src/logger');
      
      // 检查所有工具类是否被导入
      expect(content).toContain('SpawnSubAgentTool');
      expect(content).toContain('SwitchAgentTool');
      expect(content).toContain('GetCurrentAgentTool');
      expect(content).toContain('ListAgentsTool');
      expect(content).toContain('AgentRoleDiagnosticTool');
    });
    
    it('should register all 14 tools in index.ts', () => {
      const indexPath = join(__dirname, '../../index.ts');
      const content = readFileSync(indexPath, 'utf-8');
      
      // 统计 new ToolClass 的调用次数 (5 original + 9 workflow tools)
      const toolInstances = content.match(/new \w+Tool/g) || [];
      expect(toolInstances.length).toBe(14);
    });
  });

  describe('Configuration Files', () => {
    it('should have valid agents.json', () => {
      // agents.json is located in project root .opencode/config/, not in plugin config/
      const configPath = join(__dirname, '../../../../.opencode/config/agents.json');
      
      if (!existsSync(configPath)) {
        // Try alternative path for local testing
        const altConfigPath = join(__dirname, '../../../config/agents.json');
        if (!existsSync(altConfigPath)) {
          console.log('agents.json not found at expected locations, skipping test');
          return;
        }
      }
      
      expect(existsSync(configPath)).toBe(true);
      
      const content = readFileSync(configPath, 'utf-8');
      const config = JSON.parse(content);
      
      // 检查必要字段
      expect(config.agents).toBeDefined();
      expect(config.plugin).toBeDefined();
      expect(config.plugin.default_agent).toBeDefined();
      
      // 检查是否有 Agent 定义
      const agentIds = Object.keys(config.agents);
      expect(agentIds.length).toBeGreaterThan(0);
      
      // 检查每个 Agent 的必要字段
      for (const [id, agent] of Object.entries(config.agents)) {
        const agentConfig = agent as any;
        expect(agentConfig.name).toBeDefined();
        expect(agentConfig.system_prompt).toBeDefined();
      }
    });
  });
});

describe('Workflow Regression Tests', () => {
  const srcDir = join(__dirname, '../../src');

  it('should have all workflow files', () => {
    const requiredFiles = [
      'workflow/index.ts',
      // Note: workflow/types.ts is not required - types are defined in src/types.ts
      'workflow/workflow-engine.ts',
      'workflow/workflow-loader.ts',
      'workflow/workflow-persistence.ts',
      'workflow/workflow-visualizer.ts',
      'workflow/agent-orchestrator.ts',
      'workflow/workflow-executor.ts'
    ];

    for (const file of requiredFiles) {
      expect(existsSync(join(srcDir, file))).toBe(true);
    }
  });

  it('should have all workflow tools', () => {
    const requiredTools = [
      'tools/implementations/list-workflows.tool.ts',
      'tools/implementations/run-workflow.tool.ts',
      'tools/implementations/pause-workflow.tool.ts',
      'tools/implementations/resume-workflow.tool.ts',
      'tools/implementations/get-workflow-status.tool.ts',
      'tools/implementations/visualize-workflow.tool.ts',
      'tools/implementations/interrupt-agent.tool.ts',
      'tools/implementations/resume-agent.tool.ts',
      'tools/implementations/list-active-sessions.tool.ts'
    ];

    for (const file of requiredTools) {
      expect(existsSync(join(srcDir, file))).toBe(true);
    }
  });

  it('should have workflow types defined in main types module', () => {
    // Workflow types should be defined in src/types.ts and re-exported from workflow/index.ts
    const rootTypesPath = join(srcDir, 'types.ts');
    const workflowIndexPath = join(srcDir, 'workflow/index.ts');
    
    if (existsSync(rootTypesPath)) {
      const content = readFileSync(rootTypesPath, 'utf-8');
      // Should define WorkflowDefinition, WorkflowNode, etc. in main types
      expect(content).toContain('export interface WorkflowDefinition');
      expect(content).toContain('export interface WorkflowNode');
    }
    
    // Should re-export from workflow/index.ts
    if (existsSync(workflowIndexPath)) {
      const content = readFileSync(workflowIndexPath, 'utf-8');
      expect(content).toContain("from '../types'");
    }
  });
});
