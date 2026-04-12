/**
 * WorkflowVisualizer Unit Tests
 * Tests for workflow visualization in text and Mermaid formats
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { WorkflowVisualizer, createWorkflowVisualizer } from '../../../src/workflow/workflow-visualizer';
import { WorkflowDefinition } from '../../../src/types';

describe('WorkflowVisualizer', () => {
  let visualizer: WorkflowVisualizer;

  beforeEach(() => {
    visualizer = createWorkflowVisualizer();
  });

  describe('toText', () => {
    it('should generate text visualization', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'process', agent: 'agent-process', dependencies: ['start'] },
          { id: 'end', agent: 'agent-end', dependencies: ['process'] }
        ]
      };

      const output = visualizer.toText(workflow);

      expect(output).toContain('Workflow Visualization');
      expect(output).toContain('start');
      expect(output).toContain('process');
      expect(output).toContain('end');
      expect(output).toContain('agent-start');
      expect(output).toContain('agent-process');
      expect(output).toContain('agent-end');
    });

    it('should show execution order in text format', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'a', agent: 'agent-a' },
          { id: 'b', agent: 'agent-b', dependencies: ['a'] },
          { id: 'c', agent: 'agent-c', dependencies: ['b'] }
        ]
      };

      const output = visualizer.toText(workflow);

      // Should show the linear flow
      expect(output).toContain('a');
      expect(output).toContain('b');
      expect(output).toContain('c');
    });

    it('should handle empty workflow', () => {
      const workflow: WorkflowDefinition = { nodes: [] };

      const output = visualizer.toText(workflow);

      expect(output).toContain('Workflow Visualization');
      expect(output).toContain('No nodes');
    });

    it('should handle single node workflow', () => {
      const workflow: WorkflowDefinition = {
        nodes: [{ id: 'solo', agent: 'agent-solo' }]
      };

      const output = visualizer.toText(workflow);

      expect(output).toContain('solo');
      expect(output).toContain('agent-solo');
    });
  });

  describe('toMermaid', () => {
    it('should generate Mermaid diagram', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'process', agent: 'agent-process', dependencies: ['start'] },
          { id: 'end', agent: 'agent-end', dependencies: ['process'] }
        ]
      };

      const output = visualizer.toMermaid(workflow);

      expect(output).toContain('graph TD');
      expect(output).toContain('start');
      expect(output).toContain('process');
      expect(output).toContain('end');
      expect(output).toContain('start-->process');
      expect(output).toContain('process-->end');
    });

    it('should format nodes with agent info in Mermaid', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'node1', agent: 'agent-a' },
          { id: 'node2', agent: 'agent-b', dependencies: ['node1'] }
        ]
      };

      const output = visualizer.toMermaid(workflow);

      expect(output).toContain('node1[');
      expect(output).toContain('node2[');
      expect(output).toContain('agent-a');
      expect(output).toContain('agent-b');
    });

    it('should handle empty workflow in Mermaid', () => {
      const workflow: WorkflowDefinition = { nodes: [] };

      const output = visualizer.toMermaid(workflow);

      expect(output).toContain('graph TD');
    });
  });

  describe('parallel branches', () => {
    it('should handle parallel branches in text format', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'branchA', agent: 'agent-a', dependencies: ['start'] },
          { id: 'branchB', agent: 'agent-b', dependencies: ['start'] },
          { id: 'merge', agent: 'agent-merge', dependencies: ['branchA', 'branchB'] }
        ]
      };

      const output = visualizer.toText(workflow);

      expect(output).toContain('start');
      expect(output).toContain('branchA');
      expect(output).toContain('branchB');
      expect(output).toContain('merge');
      // Should indicate parallel execution
      expect(output).toContain('parallel') || expect(output).toContain('├─') || expect(output).toContain('├──');
    });

    it('should handle parallel branches in Mermaid format', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'branchA', agent: 'agent-a', dependencies: ['start'] },
          { id: 'branchB', agent: 'agent-b', dependencies: ['start'] },
          { id: 'merge', agent: 'agent-merge', dependencies: ['branchA', 'branchB'] }
        ]
      };

      const output = visualizer.toMermaid(workflow);

      expect(output).toContain('graph TD');
      expect(output).toContain('start-->branchA');
      expect(output).toContain('start-->branchB');
      expect(output).toContain('branchA-->merge');
      expect(output).toContain('branchB-->merge');
    });

    it('should show multiple parallel branches correctly', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'start', agent: 'agent-start' },
          { id: 'a', agent: 'agent-a', dependencies: ['start'] },
          { id: 'b', agent: 'agent-b', dependencies: ['start'] },
          { id: 'c', agent: 'agent-c', dependencies: ['start'] },
          { id: 'end', agent: 'agent-end', dependencies: ['a', 'b', 'c'] }
        ]
      };

      const textOutput = visualizer.toText(workflow);
      const mermaidOutput = visualizer.toMermaid(workflow);

      // Text output should show all branches
      expect(textOutput).toContain('a');
      expect(textOutput).toContain('b');
      expect(textOutput).toContain('c');

      // Mermaid output should have all edges
      expect(mermaidOutput).toContain('start-->a');
      expect(mermaidOutput).toContain('start-->b');
      expect(mermaidOutput).toContain('start-->c');
      expect(mermaidOutput).toContain('a-->end');
      expect(mermaidOutput).toContain('b-->end');
      expect(mermaidOutput).toContain('c-->end');
    });
  });

  describe('edge cases', () => {
    it('should escape special characters in Mermaid', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'node-with-brackets', agent: 'agent[test]' },
          { id: 'node-with-parens', agent: 'agent(test)', dependencies: ['node-with-brackets'] }
        ]
      };

      const output = visualizer.toMermaid(workflow);

      // Should not break Mermaid syntax
      expect(output).toContain('graph TD');
      expect(output).toContain('node-with-brackets');
      expect(output).toContain('node-with-parens');
    });

    it('should handle complex workflow with multiple paths', () => {
      const workflow: WorkflowDefinition = {
        nodes: [
          { id: 'input', agent: 'agent-input' },
          { id: 'validate', agent: 'agent-validate', dependencies: ['input'] },
          { id: 'processA', agent: 'agent-a', dependencies: ['validate'] },
          { id: 'processB', agent: 'agent-b', dependencies: ['validate'] },
          { id: 'combine', agent: 'agent-combine', dependencies: ['processA', 'processB'] },
          { id: 'output', agent: 'agent-output', dependencies: ['combine'] }
        ]
      };

      const textOutput = visualizer.toText(workflow);
      const mermaidOutput = visualizer.toMermaid(workflow);

      // Both outputs should contain all nodes
      expect(textOutput).toContain('input');
      expect(textOutput).toContain('validate');
      expect(textOutput).toContain('processA');
      expect(textOutput).toContain('processB');
      expect(textOutput).toContain('combine');
      expect(textOutput).toContain('output');

      expect(mermaidOutput).toContain('input');
      expect(mermaidOutput).toContain('validate');
      expect(mermaidOutput).toContain('processA');
      expect(mermaidOutput).toContain('processB');
      expect(mermaidOutput).toContain('combine');
      expect(mermaidOutput).toContain('output');
    });
  });
});
