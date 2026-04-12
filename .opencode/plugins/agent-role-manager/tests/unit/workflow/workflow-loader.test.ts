/**
 * WorkflowLoader 单元测试
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

vi.mock('fs');
vi.mock('path', () => ({
  join: (...args: string[]) => args.join('/'),
  extname: (path: string) => {
    const match = path.match(/\.[^.]+$/);
    return match ? match[0] : '';
  }
}));

const mockFs = {
  readFileSync: vi.fn(),
  existsSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn()
};

vi.mocked(fs).existsSync = mockFs.existsSync;
vi.mocked(fs).readFileSync = mockFs.readFileSync;
vi.mocked(fs).readdirSync = mockFs.readdirSync;
vi.mocked(fs).statSync = mockFs.statSync;

import { WorkflowLoader } from '../../../src/workflow/workflow-loader';
import { Logger } from '../../../src/logger';

const createMockLogger = (): Logger => {
  const logs: any[] = [];
  return {
    debug: vi.fn((msg: string, data?: any) => logs.push({ level: 'debug', msg, data })),
    info: vi.fn((msg: string, data?: any) => logs.push({ level: 'info', msg, data })),
    warn: vi.fn((msg: string, data?: any) => logs.push({ level: 'warn', msg, data })),
    error: vi.fn((msg: string, data?: any) => logs.push({ level: 'error', msg, data })),
    _getLogs: () => logs,
    _clearLogs: () => logs.length = 0
  } as any;
};

describe('WorkflowLoader', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let workflowLoader: WorkflowLoader;
  const workflowsDir = '/test/workflows';

  beforeEach(() => {
    logger = createMockLogger();
    workflowLoader = new WorkflowLoader(logger as any, workflowsDir);
    vi.clearAllMocks();
  });

  describe('validate', () => {
    it('should validate workflow structure - Valid workflow should pass', () => {
      const validWorkflow = {
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' },
          { id: 'node2', agent: 'agent2', action: 'action2' }
        ],
        edges: [
          { from: 'node1', to: 'node2' }
        ]
      };

      expect(() => workflowLoader.validate(validWorkflow)).not.toThrow();
    });

    it('should reject workflow without id - Missing id should throw error', () => {
      const invalidWorkflow = {
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      };

      expect(() => workflowLoader.validate(invalidWorkflow)).toThrow(
        'Workflow must have an id'
      );
    });

    it('should reject duplicate node ids - Duplicates should throw error', () => {
      const workflowWithDuplicates = {
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' },
          { id: 'node1', agent: 'agent2', action: 'action2' }
        ],
        edges: []
      };

      expect(() => workflowLoader.validate(workflowWithDuplicates)).toThrow(
        'Duplicate node id'
      );
    });

    it('should reject edges referencing non-existent nodes - Invalid edges should throw error', () => {
      const workflowWithInvalidEdges = {
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [
          { id: 'node1', agent: 'agent1', action: 'action1' }
        ],
        edges: [
          { from: 'node1', to: 'nonexistent' }
        ]
      };

      expect(() => workflowLoader.validate(workflowWithInvalidEdges)).toThrow(
        'Edge references non-existent node'
      );
    });
  });

  describe('loadFromFile', () => {
    it('should load and validate workflow from JSON file', () => {
      const workflowJson = JSON.stringify({
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });

      (mockFs.existsSync as any).mockImplementation((path: string) => path === '/test/workflow.json');
      (mockFs.readFileSync as any).mockImplementation(() => workflowJson);

      const workflow = workflowLoader.loadFromFile('/test/workflow.json');

      expect(workflow).toBeDefined();
      expect(workflow.id).toBe('test-workflow');
      expect(workflow.name).toBe('Test Workflow');
    });

    it('should throw error for invalid JSON', () => {
      (mockFs.existsSync as any).mockImplementation((path: string) => path === '/test/workflow.json');
      (mockFs.readFileSync as any).mockImplementation(() => 'invalid json');

      expect(() => workflowLoader.loadFromFile('/test/workflow.json')).toThrow();
    });

    it('should throw error for YAML file (suggests JSON)', () => {
      (mockFs.existsSync as any).mockImplementation((path: string) => path === '/test/workflow.yaml');
      (mockFs.readFileSync as any).mockImplementation(() => 'id: test\nname: Test');

      expect(() => workflowLoader.loadFromFile('/test/workflow.yaml')).toThrow(
        'YAML parsing not supported'
      );
    });
  });

  describe('load', () => {
    it('should load single workflow by id - load() should find by ID', () => {
      const workflowJson = JSON.stringify({
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });

      (mockFs.existsSync as any).mockImplementation((path: string) => 
        path === '/test/workflows/test-workflow.json'
      );
      (mockFs.readFileSync as any).mockImplementation(() => workflowJson);

      const workflow = workflowLoader.load('test-workflow');

      expect(workflow).toBeDefined();
      expect(workflow?.id).toBe('test-workflow');
    });

    it('should return null if workflow not found', () => {
      (mockFs.existsSync as any).mockImplementation(() => false);

      const workflow = workflowLoader.load('nonexistent');

      expect(workflow).toBeNull();
    });

    it('should try .yaml extension', () => {
      const workflowYaml = JSON.stringify({
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });

      (mockFs.existsSync as any).mockImplementation((path: string) => {
        if (path === '/test/workflows/test-workflow.json') return false;
        if (path === '/test/workflows/test-workflow.yaml') return true;
        return false;
      });
      (mockFs.readFileSync as any).mockImplementation(() => workflowYaml);

      const workflow = workflowLoader.load('test-workflow');

      expect(workflow).toBeNull();
    });

    it('should try .yml extension', () => {
      const workflowYml = JSON.stringify({
        id: 'test-workflow',
        name: 'Test Workflow',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });

      (mockFs.existsSync as any).mockImplementation((path: string) => {
        if (path === '/test/workflows/test-workflow.json') return false;
        if (path === '/test/workflows/test-workflow.yaml') return false;
        if (path === '/test/workflows/test-workflow.yml') return true;
        return false;
      });
      (mockFs.readFileSync as any).mockImplementation(() => workflowYml);

      const workflow = workflowLoader.load('test-workflow');

      expect(workflow).toBeNull();
    });
  });

  describe('loadAll', () => {
    it('should load all workflows from directory - loadAll() should find all JSON files', () => {
      let existsCheckCount = 0;
      (mockFs.existsSync as any).mockImplementation((path: string) => {
        existsCheckCount++;
        if (path === '/test/workflows') return true;
        if (path.includes('workflow1.json') || path.includes('workflow2.json')) return true;
        return false;
      });
      (mockFs.readdirSync as any).mockImplementation(() => ['workflow1.json', 'workflow2.json', 'readme.md']);
      (mockFs.statSync as any).mockImplementation(() => ({ isFile: () => true }));

      const workflowJson1 = JSON.stringify({
        id: 'workflow1',
        name: 'Workflow 1',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });
      const workflowJson2 = JSON.stringify({
        id: 'workflow2',
        name: 'Workflow 2',
        version: '1.0.0',
        nodes: [{ id: 'node1', agent: 'agent1', action: 'action1' }],
        edges: []
      });

      (mockFs.readFileSync as any).mockImplementation((path: string) => {
        if (path.includes('workflow1.json')) return workflowJson1;
        if (path.includes('workflow2.json')) return workflowJson2;
        return '# README';
      });

      const workflows = workflowLoader.loadAll();

      expect(workflows).toHaveLength(2);
      expect(workflows.map(w => w.id)).toContain('workflow1');
      expect(workflows.map(w => w.id)).toContain('workflow2');
    });
  });
});
