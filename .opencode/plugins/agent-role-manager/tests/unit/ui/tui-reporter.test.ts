import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TUIProgressReporter } from '../../../src/ui/tui-reporter';

describe('TUIProgressReporter', () => {
  let reporter: TUIProgressReporter;
  let mockClient: any;
  let showToastCalls: any[];

  beforeEach(() => {
    showToastCalls = [];
    mockClient = {
      tui: {
        showToast: vi.fn(async (params: any) => {
          showToastCalls.push(params);
        })
      }
    };
    reporter = new TUIProgressReporter(mockClient);
  });

  test('should call showToast with flat parameters (not nested body)', async () => {
    await reporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'completed',
      title: 'Test Agent'
    });

    expect(showToastCalls).toHaveLength(1);
    const call = showToastCalls[0];
    
    // 关键断言：参数必须平铺，不是 { body: { ... } }
    expect(call).toHaveProperty('title');
    expect(call).toHaveProperty('message');
    expect(call).toHaveProperty('variant');
    expect(call).toHaveProperty('duration');
    expect(call.body).toBeUndefined();
    
    expect(call.title).toBe('Test Agent');
    expect(call.variant).toBe('success');
  });

  test('should use default title when not provided', async () => {
    await reporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'running'
    });

    const call = showToastCalls[0];
    expect(call.title).toBe('Agent plugin-coder');
  });

  test('should not throw when tui is unavailable', async () => {
    const noTuiReporter = new TUIProgressReporter({});
    
    await expect(noTuiReporter.reportAgentStatus({
      sessionId: 'test-session',
      nodeId: 'node-1',
      agentId: 'plugin-coder',
      status: 'completed'
    })).resolves.not.toThrow();
  });

  test('should report workflow progress with title', async () => {
    await reporter.reportWorkflowProgress({
      instanceId: 'wf-1',
      workflowId: 'test-wf',
      workflowName: 'Test Workflow',
      title: 'Workflow Running',
      status: 'running',
      currentNode: 'node-1',
      completedNodes: 1,
      totalNodes: 4,
      failedNodes: 0
    });

    const call = showToastCalls[0];
    expect(call.title).toBe('Workflow Running');
    expect(call.message).toContain('25%');
  });

  test('should show milestone progress at 25%', async () => {
    await reporter.reportWorkflowProgress({
      instanceId: 'wf-1',
      workflowId: 'test-wf',
      status: 'running',
      completedNodes: 1,
      totalNodes: 4,
      failedNodes: 0
    });

    expect(showToastCalls.length).toBeGreaterThan(0);
  });

  test('should include batch progress in message', async () => {
    await reporter.reportWorkflowProgress({
      instanceId: 'wf-1',
      workflowId: 'test-wf',
      status: 'running',
      currentNode: 'node-1',
      completedNodes: 2,
      totalNodes: 5,
      failedNodes: 0,
      batchProgress: {
        currentBatch: 2,
        totalBatches: 10,
        batchSize: 1000
      }
    });

    const call = showToastCalls[0];
    expect(call.message).toContain('Batch');
    expect(call.message).toContain('2/10');
  });

  test('should include loop progress in message', async () => {
    await reporter.reportWorkflowProgress({
      instanceId: 'wf-1',
      workflowId: 'test-wf',
      status: 'running',
      currentNode: 'gate-1',
      completedNodes: 3,
      totalNodes: 5,
      failedNodes: 0,
      loopProgress: { 'gate-1': 2 }
    });

    const call = showToastCalls[0];
    expect(call.message).toContain('Loops:');
    expect(call.message).toContain('gate-1=2');
  });

  test('should report message with correct variant', async () => {
    await reporter.reportMessage('error', 'Test error message');

    const call = showToastCalls[0];
    expect(call.title).toBe('Workflow');
    expect(call.message).toBe('Test error message');
    expect(call.variant).toBe('error');
    expect(call.duration).toBe(6000);
  });
});
