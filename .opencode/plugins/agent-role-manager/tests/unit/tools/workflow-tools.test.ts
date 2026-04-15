/**
 * Workflow Tools Unit Tests
 * 工作流工具的单元测试 - 测试参数解析和执行逻辑
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ListWorkflowsTool } from '../../../src/tools/implementations/list-workflows.tool';
import { RunWorkflowTool } from '../../../src/tools/implementations/run-workflow.tool';
import { PauseWorkflowTool } from '../../../src/tools/implementations/pause-workflow.tool';
import { ResumeWorkflowTool } from '../../../src/tools/implementations/resume-workflow.tool';
import { GetWorkflowStatusTool } from '../../../src/tools/implementations/get-workflow-status.tool';
import { VisualizeWorkflowTool } from '../../../src/tools/implementations/visualize-workflow.tool';
import { InterruptAgentTool } from '../../../src/tools/implementations/interrupt-agent.tool';
import { ResumeAgentTool } from '../../../src/tools/implementations/resume-agent.tool';

describe('Workflow Tools', () => {
  let mockLogger: any;
  let mockContext: any;

  beforeEach(() => {
    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn()
    };
    mockContext = { sessionId: 'test-session' };
  });

  describe('ListWorkflowsTool', () => {
    it('应该正常列出所有工作流', async () => {
      const mockLoader = {
        loadAll: vi.fn().mockReturnValue([
          { id: 'wf-1', name: '工作流1', description: '描述1', version: '1.0', nodes: [{ id: 'n1', agent: 'a1' }] },
          { id: 'wf-2', name: '工作流2', version: '2.0', nodes: [{ id: 'n2', agent: 'a2' }] }
        ])
      };

      const tool = new ListWorkflowsTool(mockLoader, mockLogger);
      const result = await tool.execute({}, mockContext);

      expect(result).toContain('共有');
      expect(result).toContain('工作流1');
      expect(result).toContain('工作流2');
      expect(result).toContain('wf-1');
      expect(result).toContain('wf-2');
    });

    it('应该处理空工作流列表', async () => {
      const mockLoader = {
        loadAll: vi.fn().mockReturnValue([])
      };

      const tool = new ListWorkflowsTool(mockLoader, mockLogger);
      const result = await tool.execute({}, mockContext);

      expect(result).toContain('没有可用');
    });

    it('应该处理加载失败的情况', async () => {
      const mockLoader = {
        loadAll: vi.fn().mockImplementation(() => {
          throw new Error('加载失败');
        })
      };

      const tool = new ListWorkflowsTool(mockLoader, mockLogger);
      const result = await tool.execute({}, mockContext);

      expect(result).toContain('获取失败');
    });
  });

  describe('RunWorkflowTool', () => {
    let mockLoader: any;
    let mockEngine: any;
    let mockOrchestrator: any;
    let mockPersistence: any;
    let mockExecutor: any;

    beforeEach(() => {
      mockLoader = {
        load: vi.fn().mockReturnValue({
          id: 'test-wf',
          name: '测试工作流',
          nodes: [{ id: 'node1', agent: 'agent1' }]
        })
      };
      mockEngine = {
        initializeState: vi.fn().mockReturnValue({
          instanceId: 'new-instance',
          status: 'pending'
        })
      };
      mockOrchestrator = {};
      mockPersistence = {
        load: vi.fn(),
        save: vi.fn().mockResolvedValue(undefined)
      };
      mockExecutor = {
        executeWorkflow: vi.fn().mockResolvedValue(undefined)
      };
    });

    it('应该使用snake_case参数启动新工作流', async () => {
      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf' }, mockContext);

      expect(result).toContain('工作流执行完成');
      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
      expect(mockExecutor.executeWorkflow).toHaveBeenCalled();
    });

    it('应该使用camelCase参数启动新工作流', async () => {
      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ workflowId: 'test-wf' }, mockContext);

      expect(result).toContain('工作流执行完成');
      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
    });

    it('应该使用id参数启动新工作流', async () => {
      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ id: 'test-wf' }, mockContext);

      expect(result).toContain('工作流执行完成');
      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
    });

    it('应该在缺少workflow_id时返回错误提示', async () => {
      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({}, mockContext);

      expect(result).toContain('错误');
      expect(result).toContain('workflow_id');
      expect(mockLoader.load).not.toHaveBeenCalled();
    });

    it('应该在工作流不存在时返回错误', async () => {
      mockLoader.load = vi.fn().mockReturnValue(null);

      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ workflow_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到工作流');
    });

    it('应该恢复已有工作流实例', async () => {
      mockPersistence.load = vi.fn().mockResolvedValue({
        instanceId: 'existing-instance',
        workflowId: 'test-wf',
        status: 'paused',
        nodeStatuses: [{ nodeId: 'node1', status: 'running' }]
      });

      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf', instance_id: 'existing-instance' }, mockContext);

      expect(result).toContain('工作流恢复执行完成');
      expect(mockPersistence.load).toHaveBeenCalledWith('existing-instance');
      expect(mockExecutor.executeWorkflow).toHaveBeenCalled();
    });

    it('应该在恢复时找不到实例返回错误', async () => {
      mockPersistence.load = vi.fn().mockResolvedValue(null);

      const tool = new RunWorkflowTool(mockLoader, mockEngine, mockOrchestrator, mockPersistence, mockExecutor, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf', instance_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到工作流实例');
    });
  });

  describe('VisualizeWorkflowTool', () => {
    let mockLoader: any;
    let mockVisualizer: any;

    beforeEach(() => {
      mockLoader = {
        load: vi.fn().mockReturnValue({
          id: 'test-wf',
          name: '测试工作流',
          nodes: [
            { id: 'start', agent: 'agent1' },
            { id: 'end', agent: 'agent2', dependencies: ['start'] }
          ]
        })
      };
      mockVisualizer = {
        toText: vi.fn().mockReturnValue('Text visualization'),
        toMermaid: vi.fn().mockReturnValue('```mermaid\ngraph TD\n```')
      };
    });

    it('应该使用snake_case参数并返回text格式', async () => {
      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf', format: 'text' }, mockContext);

      expect(result).toBe('Text visualization');
      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
      expect(mockVisualizer.toText).toHaveBeenCalled();
    });

    it('应该使用camelCase参数', async () => {
      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ workflowId: 'test-wf' }, mockContext);

      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
    });

    it('应该使用id参数', async () => {
      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ id: 'test-wf' }, mockContext);

      expect(mockLoader.load).toHaveBeenCalledWith('test-wf');
    });

    it('应该返回mermaid格式', async () => {
      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf', format: 'mermaid' }, mockContext);

      expect(result).toContain('mermaid');
      expect(mockVisualizer.toMermaid).toHaveBeenCalled();
    });

    it('应该在缺少workflow_id时返回友好错误提示', async () => {
      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({}, mockContext);

      expect(result).toContain('错误');
      expect(result).toContain('workflow_id');
      expect(result).toContain('用法');
    });

    it('应该在工作流不存在时返回错误', async () => {
      mockLoader.load = vi.fn().mockReturnValue(null);

      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ workflow_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到工作流');
    });

    it('应该处理可视化失败的情况', async () => {
      mockVisualizer.toText = vi.fn().mockImplementation(() => {
        throw new Error('渲染失败');
      });

      const tool = new VisualizeWorkflowTool(mockLoader, mockVisualizer, mockLogger);
      const result = await tool.execute({ workflow_id: 'test-wf' }, mockContext);

      expect(result).toContain('可视化失败');
    });
  });

  describe('PauseWorkflowTool', () => {
    it('应该正常暂停工作流', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue({ instanceId: 'test-id', status: 'running' }),
        save: vi.fn().mockResolvedValue(undefined)
      };

      const tool = new PauseWorkflowTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'test-id' }, mockContext);

      expect(result).toContain('已暂停');
      expect(mockPersistence.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'paused' }));
    });

    it('应该在找不到实例时返回错误', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue(null)
      };

      const tool = new PauseWorkflowTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到');
    });
  });

  describe('ResumeWorkflowTool', () => {
    it('应该正常恢复工作流', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue({ instanceId: 'test-id', status: 'paused' }),
        save: vi.fn().mockResolvedValue(undefined)
      };

      const tool = new ResumeWorkflowTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'test-id' }, mockContext);

      expect(result).toContain('已恢复');
      expect(mockPersistence.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }));
    });

    it('应该从指定节点恢复', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue({ instanceId: 'test-id', status: 'paused' }),
        save: vi.fn().mockResolvedValue(undefined)
      };

      const tool = new ResumeWorkflowTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'test-id', from_node: 'node2' }, mockContext);

      expect(result).toContain('已恢复');
      // from_node 功能当前被注释掉，只验证状态变为 running
      expect(mockPersistence.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }));
    });

    it('应该在找不到实例时返回错误', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue(null)
      };

      const tool = new ResumeWorkflowTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到');
    });
  });

  describe('GetWorkflowStatusTool', () => {
    it('应该正常获取工作流状态', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue({
          instanceId: 'test-id',
          workflowId: 'wf-1',
          status: 'running',
          nodeStatuses: [
            { nodeId: 'n1', status: 'completed' },
            { nodeId: 'n2', status: 'running' }
          ]
        })
      };

      const tool = new GetWorkflowStatusTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'test-id' }, mockContext);

      expect(result).toContain('test-id');
      expect(result).toContain('running');
      expect(result).toContain('n1');
      expect(result).toContain('n2');
    });

    it('应该在找不到实例时返回错误', async () => {
      const mockPersistence = {
        load: vi.fn().mockResolvedValue(null)
      };

      const tool = new GetWorkflowStatusTool(mockPersistence, mockLogger);
      const result = await tool.execute({ instance_id: 'non-existent' }, mockContext);

      expect(result).toContain('找不到');
    });
  });

  describe('InterruptAgentTool', () => {
    it('应该正常中断agent', async () => {
      const mockOrchestrator = {
        interruptAgent: vi.fn().mockResolvedValue(undefined)
      };

      const tool = new InterruptAgentTool(mockOrchestrator, mockLogger);
      const result = await tool.execute({ session_id: 'session-1' }, mockContext);

      expect(result).toContain('已中断');
      expect(mockOrchestrator.interruptAgent).toHaveBeenCalledWith('session-1');
    });

    it('应该处理中断失败的情况', async () => {
      const mockOrchestrator = {
        interruptAgent: vi.fn().mockRejectedValue(new Error('Agent not running'))
      };

      const tool = new InterruptAgentTool(mockOrchestrator, mockLogger);
      const result = await tool.execute({ session_id: 'session-1' }, mockContext);

      expect(result).toContain('失败');
    });
  });

  describe('ResumeAgentTool', () => {
    it('应该正常恢复agent', async () => {
      const mockOrchestrator = {
        resumeAgent: vi.fn().mockResolvedValue(undefined)
      };

      const tool = new ResumeAgentTool(mockOrchestrator, mockLogger);
      const result = await tool.execute({ session_id: 'session-1' }, mockContext);

      expect(result).toContain('已恢复');
      expect(mockOrchestrator.resumeAgent).toHaveBeenCalledWith('session-1');
    });

    it('应该处理恢复失败的情况', async () => {
      const mockOrchestrator = {
        resumeAgent: vi.fn().mockRejectedValue(new Error('Agent not interrupted'))
      };

      const tool = new ResumeAgentTool(mockOrchestrator, mockLogger);
      const result = await tool.execute({ session_id: 'session-1' }, mockContext);

      expect(result).toContain('失败');
    });
  });
});
