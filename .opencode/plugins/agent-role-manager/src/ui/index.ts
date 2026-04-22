/**
 * UI Layer - 用户界面层
 * 负责将系统内部状态展示给用户
 * 
 * 设计原则：
 * 1. 核心逻辑不直接依赖具体 UI，只依赖 IProgressReporter 接口
 * 2. 支持多种 UI 后端（TUI Toast, WebSocket, Log 等）
 * 3. 可通过 CompositeProgressReporter 组合多个后端
 */

export { CompositeProgressReporter, NoopProgressReporter } from './progress-reporter';

export type {
  IProgressReporter,
  AgentProgressInfo,
  WorkflowProgressInfo
} from './progress-reporter';

export { TUIProgressReporter } from './tui-reporter';
export { LogProgressReporter } from './log-reporter';
