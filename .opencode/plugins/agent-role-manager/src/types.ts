/**
 * Agent Role Manager Plugin
 * 类型定义文件
 */

// Agent 角色定义
export interface AgentRole {
  id: string;
  name: string;
  system_prompt: string;
  skills?: string[];
  inherit_from?: string;
  task_templates?: { [templateName: string]: string };
  context_generation?: {
    enabled: boolean;
    output_format: string;
    template: string;
  };
  subagent_launcher?: {
    enabled: boolean;
    can_spawn: string[];
    context_assembly: string;
  };
}

// Agent 配置
export interface AgentConfig {
  agents: { [id: string]: AgentRole };
  plugin: {
    default_agent: string;
    auto_detect_agent?: boolean;
    subagent_auto_init?: boolean;
  };
}

// Session Agent 状态
export interface SessionAgentState {
  current_agent: string;
  agent_history: Array<{
    agent: string;
    timestamp: number;
    reason?: string;
  }>;
  inherited_from?: string;
  overrides?: {
    system_prompt?: string;
    skills?: string[];
  };
  task_injected?: boolean;
  context_ref?: string;
}

// SubAgent 启动配置
export interface SubAgentLaunchConfig {
  target_agent: string;
  task_type?: string;
  task_description?: string;
  task_params?: Record<string, any>;
  custom_task?: string;
  inherit_role?: boolean;
  context_ref?: string;
  context_generation?: {
    generator_agent: string;
    input_template: string;
  };
}

// 日志级别
export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error'
}

// 日志条目
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  data?: any;
}

// 插件上下文
export interface PluginContext {
  project: any;
  client: any;
  $: any;
  directory: string;
  worktree: string;
  log: (level: LogLevel, module: string, message: string, data?: any) => void;
}

// ===================== Workflow Types =====================

// 工作流节点
export interface WorkflowNode {
  id: string;
  agent: string;
  action: string;
  dependencies?: string[];
  input?: Record<string, any>;
  output?: string;
}

// 循环反馈配置
export interface WorkflowLoop {
  gateNode: string;
  resetNodes: string[];
  maxIterations?: number;
  failureKeywords?: string[];
}

// 工作流定义
export interface WorkflowDefinition {
  id: string;
  name: string;
  description?: string;
  version?: string;
  nodes: WorkflowNode[];
  loops?: WorkflowLoop[];
}

// 节点状态
export type NodeStatusType = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface NodeStatus {
  nodeId: string;
  status: NodeStatusType;
  output: any;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

// 工作流状态
export type WorkflowStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed';

export interface WorkflowState {
  instanceId: string;
  workflowId: string;
  status: WorkflowStatus;
  nodes: WorkflowNode[];
  nodeStatuses: NodeStatus[];
  context?: Record<string, any>;
  startedAt?: string;
  completedAt?: string;
  // 恢复相关字段
  resumedAt?: string;        // 上次恢复时间
  resumeCount?: number;      // 恢复次数
  lastSavedAt?: string;      // 上次保存时间
}
