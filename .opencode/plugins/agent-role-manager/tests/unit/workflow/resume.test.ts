import { WorkflowPersistence } from '../../../src/workflow/workflow-persistence';
import { WorkflowState } from '../../../src/types';
import { createLogger } from '../../../src/logger';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';

describe('WorkflowPersistence - Resume', () => {
  let persistence: WorkflowPersistence;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `wf-test-${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });
    const logger = createLogger('test');
    persistence = new WorkflowPersistence(logger, tempDir);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('canResume should return true for running workflow with pending nodes', async () => {
    const state: WorkflowState = {
      instanceId: 'test-1',
      workflowId: 'test-wf',
      status: 'running',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'pending', output: null, error: null, startedAt: null, completedAt: null }
      ],
      startedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-1');
    expect(result.canResume).toBe(true);
    expect(result.state).toBeDefined();
  });

  test('canResume should return false for completed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'test-2',
      workflowId: 'test-wf',
      status: 'completed',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'completed', output: 'done', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
      ],
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-2');
    expect(result.canResume).toBe(false);
    expect(result.reason).toContain('already completed');
  });

  test('canResume should return true for failed workflow', async () => {
    const state: WorkflowState = {
      instanceId: 'test-3',
      workflowId: 'test-wf',
      status: 'failed',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'failed', output: null, error: 'Timeout', startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' }
      ],
      startedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-3');
    expect(result.canResume).toBe(true);
  });

  test('canResume should return false for non-existent workflow', async () => {
    const result = await persistence.canResume('non-existent');
    expect(result.canResume).toBe(false);
    expect(result.reason).toContain('not found');
  });

  test('canResume should return false when all nodes are completed', async () => {
    const state: WorkflowState = {
      instanceId: 'test-4',
      workflowId: 'test-wf',
      status: 'running',
      nodes: [
        { id: 'n1', agent: 'default', action: 'test1' },
        { id: 'n2', agent: 'default', action: 'test2' }
      ],
      nodeStatuses: [
        { nodeId: 'n1', status: 'completed', output: 'done1', error: null, startedAt: '2024-01-01T00:00:00Z', completedAt: '2024-01-01T00:01:00Z' },
        { nodeId: 'n2', status: 'completed', output: 'done2', error: null, startedAt: '2024-01-01T00:02:00Z', completedAt: '2024-01-01T00:03:00Z' }
      ],
      startedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const result = await persistence.canResume('test-4');
    expect(result.canResume).toBe(false);
    expect(result.reason).toContain('No pending');
  });

  test('save should persist state with resume fields', async () => {
    const state: WorkflowState = {
      instanceId: 'test-5',
      workflowId: 'test-wf',
      status: 'running',
      nodes: [{ id: 'n1', agent: 'default', action: 'test' }],
      nodeStatuses: [
        { nodeId: 'n1', status: 'running', output: null, error: null, startedAt: new Date().toISOString(), completedAt: null }
      ],
      startedAt: new Date().toISOString(),
      resumedAt: new Date().toISOString(),
      resumeCount: 1,
      lastSavedAt: new Date().toISOString()
    };
    await persistence.save(state);

    const loaded = await persistence.load('test-5');
    expect(loaded).toBeDefined();
    expect(loaded!.resumedAt).toBeDefined();
    expect(loaded!.resumeCount).toBe(1);
    expect(loaded!.lastSavedAt).toBeDefined();
  });
});
