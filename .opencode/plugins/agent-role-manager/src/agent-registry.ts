/**
 * Agent 注册表模块
 * 管理所有 Agent 角色的注册和查询
 */

import { AgentRole, AgentConfig } from './types';
import { Logger } from './logger';

export class AgentRegistry {
  private agents: Map<string, AgentRole> = new Map();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * 从配置初始化注册表
   */
  initialize(config: AgentConfig): void {
    this.logger.info('Initializing agent registry', { agentCount: Object.keys(config.agents).length });
    
    this.agents.clear();
    
    for (const [id, agent] of Object.entries(config.agents)) {
      this.register({ ...agent, id });
    }

    this.logger.info('Agent registry initialized');
  }

  /**
   * 注册 Agent
   */
  register(agent: AgentRole): void {
    this.agents.set(agent.id, agent);
    this.logger.debug('Agent registered', { 
      id: agent.id, 
      name: agent.name,
      skills: agent.skills?.length || 0 
    });
  }

  /**
   * 注销 Agent
   */
  unregister(id: string): void {
    const existed = this.agents.delete(id);
    if (existed) {
      this.logger.debug('Agent unregistered', { id });
    }
  }

  /**
   * 获取 Agent
   */
  get(id: string): AgentRole | undefined {
    return this.agents.get(id);
  }

  /**
   * 获取所有 Agent
   */
  getAll(): AgentRole[] {
    return Array.from(this.agents.values());
  }

  /**
   * 根据技能查找 Agent
   */
  getBySkill(skill: string): AgentRole[] {
    return this.getAll().filter(agent => 
      agent.skills?.includes(skill)
    );
  }

  /**
   * 检查 Agent 是否存在
   */
  has(id: string): boolean {
    return this.agents.has(id);
  }

  /**
   * 获取 Agent 数量
   */
  size(): number {
    return this.agents.size;
  }

  /**
   * 获取默认 Agent
   */
  getDefault(defaultId: string): AgentRole {
    const agent = this.get(defaultId);
    if (!agent) {
      this.logger.error('Default agent not found', { defaultId });
      throw new Error(`Default agent "${defaultId}" not found`);
    }
    return agent;
  }
}

/**
 * 创建 Agent 注册表
 */
export function createAgentRegistry(logger: Logger): AgentRegistry {
  return new AgentRegistry(logger);
}
