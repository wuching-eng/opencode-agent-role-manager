/**
 * WorkflowPersistence Unit Tests
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { WorkflowPersistence, createWorkflowPersistence } from '../../../src/workflow/workflow-persistence';
import { createMockLogger } from '../../mocks';
import { WorkflowState } from '../../../src/types';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('WorkflowPersistence', () => {
  let logger: ReturnType<typeof createMockLogger>;
  let persistence: WorkflowPersistence;
  let tempDir: string;

  beforeEach(async () => {
    logger = createMockLogger();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'workflow-test-'));
    persistence = createWorkflowPersistence(logger as any, tempDir);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe('save', () => {
    it('should save workflow state', async () => {
      const state: WorkflowState = {
        instanceId: 'workflow-1',
        status: 'running',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: [
          { nodeId: 'node1', status: 'completed', output: { result: 'success' }, error: null, startedAt: null, completedAt: null }
        ]
      };

      await persistence.save(state);

      const fileContent = await fs.readFile(path.join(tempDir, 'workflow-1.json'), 'utf-8');
      const loaded = JSON.parse(fileContent);
      
      expect(loaded.instanceId).toBe('workflow-1');
      expect(loaded.status).toBe('running');
    });
  });

  describe('load', () => {
    it('should load workflow state', async () => {
      const state: WorkflowState = {
        instanceId: 'workflow-2',
        status: 'running',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: [
          { nodeId: 'node1', status: 'completed', output: { result: 'success' }, error: null, startedAt: null, completedAt: null }
        ]
      };

      await persistence.save(state);
      const loaded = await persistence.load('workflow-2');

      expect(loaded).not.toBeNull();
      expect(loaded?.instanceId).toBe('workflow-2');
      expect(loaded?.status).toBe('running');
    });

    it('should return null for missing state file', async () => {
      const loaded = await persistence.load('nonexistent');
      
      expect(loaded).toBeNull();
    });
  });

  describe('listActive', () => {
    it('should list active workflows', async () => {
      const running: WorkflowState = {
        instanceId: 'workflow-running',
        status: 'running',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: []
      };

      const completed: WorkflowState = {
        instanceId: 'workflow-completed',
        status: 'completed',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: []
      };

      await persistence.save(running);
      await persistence.save(completed);

      const active = await persistence.listActive();

      expect(active).toHaveLength(1);
      expect(active[0].instanceId).toBe('workflow-running');
    });

    it('should return only non-completed workflows', async () => {
      const failed: WorkflowState = {
        instanceId: 'workflow-failed',
        status: 'failed',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: []
      };

      await persistence.save(failed);

      const active = await persistence.listActive();

      expect(active).toHaveLength(0);
    });
  });

  describe('archive', () => {
    it('should archive completed workflow', async () => {
      const state: WorkflowState = {
        instanceId: 'workflow-to-archive',
        status: 'completed',
        nodes: [{ id: 'node1', agent: 'agent-a' }],
        nodeStatuses: []
      };

      await persistence.save(state);
      await persistence.archive('workflow-to-archive');

      const archived = await fs.readFile(path.join(tempDir, 'archive', 'workflow-to-archive.json'), 'utf-8');
      expect(archived).toBeDefined();

      const exists = await fs.access(path.join(tempDir, 'workflow-to-archive.json')).then(() => true).catch(() => false);
      expect(exists).toBe(false);
    });
  });

  describe('save and load roundtrip', () => {
    it('should save and load should return same state', async () => {
      const original: WorkflowState = {
        instanceId: 'workflow-roundtrip',
        status: 'running',
        nodes: [
          { id: 'node1', agent: 'agent-a' },
          { id: 'node2', agent: 'agent-b', dependencies: ['node1'] }
        ],
        nodeStatuses: [
          { nodeId: 'node1', status: 'completed', output: { result: 'success' }, error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
        ]
      };

      await persistence.save(original);
      const loaded = await persistence.load('workflow-roundtrip');

      expect(loaded).not.toBeNull();
      expect(loaded?.instanceId).toBe(original.instanceId);
      expect(loaded?.status).toBe(original.status);
      expect(loaded?.nodes).toEqual(original.nodes);
    });
  });
});