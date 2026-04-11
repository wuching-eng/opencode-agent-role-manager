/**
 * 配置加载器模块
 * 负责加载和解析 agents.json 配置文件
 */

import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { AgentConfig, AgentRole } from './types';
import { Logger } from './logger';

export class ConfigLoader {
  private configPath: string;
  private logger: Logger;
  private cache?: AgentConfig;

  constructor(configPath: string, logger: Logger) {
    this.configPath = configPath;
    this.logger = logger;
  }

  /**
   * 加载配置文件
   */
  async load(): Promise<AgentConfig> {
    this.logger.info('Loading configuration', { path: this.configPath });

    // 检查配置文件是否存在
    if (!existsSync(this.configPath)) {
      this.logger.warn('Configuration file not found, using default config', { path: this.configPath });
      return this.getDefaultConfig();
    }

    try {
      // 读取配置文件
      const content = readFileSync(this.configPath, 'utf-8');
      
      // 解析 JSON
      let config: AgentConfig;
      if (this.configPath.endsWith('.json')) {
        config = JSON.parse(content) as AgentConfig;
      } else {
        // 尝试动态导入 yaml
        try {
          const YAML = await import('yaml');
          const parseFn = YAML.parse || (YAML as any).default?.parse;
          if (parseFn) {
            config = parseFn(content) as AgentConfig;
          } else {
            throw new Error('YAML parse not available');
          }
        } catch (yamlError) {
          this.logger.warn('YAML parse failed, using default config', { error: (yamlError as Error).message });
          return this.getDefaultConfig();
        }
      }

      // 验证配置
      this.validateConfig(config);

      // 处理继承关系
      this.processInheritance(config);

      this.cache = config;
      this.logger.info('Configuration loaded successfully', { 
        agentCount: Object.keys(config.agents).length,
        defaultAgent: config.plugin.default_agent 
      });

      return config;
    } catch (error) {
      this.logger.error('Failed to load configuration', { error: (error as Error).message });
      return this.getDefaultConfig();
    }
  }

  /**
   * 重新加载配置
   */
  async reload(): Promise<AgentConfig> {
    this.logger.info('Reloading configuration');
    this.cache = undefined;
    return this.load();
  }

  /**
   * 验证配置格式
   */
  private validateConfig(config: any): void {
    if (!config) {
      throw new Error('Configuration is empty');
    }

    if (!config.agents || typeof config.agents !== 'object') {
      throw new Error('Configuration must have "agents" object');
    }

    if (!config.plugin) {
      throw new Error('Configuration must have "plugin" section');
    }

    if (!config.plugin.default_agent) {
      throw new Error('Configuration must specify plugin.default_agent');
    }

    // 验证每个 agent 定义
    for (const [id, agent] of Object.entries(config.agents)) {
      if (!agent || typeof agent !== 'object') {
        throw new Error(`Agent "${id}" definition is invalid`);
      }

      const role = agent as AgentRole;
      if (!role.name) {
        throw new Error(`Agent "${id}" must have a name`);
      }

      if (!role.system_prompt) {
        throw new Error(`Agent "${id}" must have a system_prompt`);
      }

      // 检查循环继承
      if (role.inherit_from) {
        this.checkCircularInheritance(config.agents, id, role.inherit_from, [id]);
      }
    }

    // 验证默认 agent 是否存在
    if (!config.agents[config.plugin.default_agent]) {
      throw new Error(`Default agent "${config.plugin.default_agent}" not found`);
    }

    this.logger.debug('Configuration validation passed');
  }

  /**
   * 检查循环继承
   */
  private checkCircularInheritance(
    agents: { [id: string]: AgentRole },
    currentId: string,
    inheritFrom: string,
    visited: string[]
  ): void {
    if (visited.includes(inheritFrom)) {
      throw new Error(`Circular inheritance detected: ${visited.join(' -> ')} -> ${inheritFrom}`);
    }

    const parent = agents[inheritFrom];
    if (!parent) {
      throw new Error(`Agent "${currentId}" inherits from non-existent agent "${inheritFrom}"`);
    }

    if (parent.inherit_from) {
      this.checkCircularInheritance(agents, inheritFrom, parent.inherit_from, [...visited, inheritFrom]);
    }
  }

  /**
   * 处理继承关系，合并 system_prompt 和 skills
   */
  private processInheritance(config: AgentConfig): void {
    for (const [id, agent] of Object.entries(config.agents)) {
      if (agent.inherit_from) {
        const parent = config.agents[agent.inherit_from];
        if (parent) {
          // 合并 system_prompt（子类在前，父类在后）
          agent.system_prompt = `${agent.system_prompt}\n\n${parent.system_prompt}`;

          // 合并 skills（去重）
          if (parent.skills || agent.skills) {
            const parentSkills = parent.skills || [];
            const currentSkills = agent.skills || [];
            agent.skills = [...new Set([...currentSkills, ...parentSkills])];
          }

          this.logger.debug('Processed inheritance', { 
            agent: id, 
            inheritsFrom: agent.inherit_from 
          });
        }
      }
    }
  }

  /**
   * 获取默认配置
   */
  private getDefaultConfig(): AgentConfig {
    return {
      agents: {
        default: {
          id: 'default',
          name: '通用助手',
          system_prompt: '你是一个专业的编程助手，擅长分析和解决软件工程问题。'
        }
      },
      plugin: {
        default_agent: 'default',
        auto_detect_agent: false,
        subagent_auto_init: true
      }
    };
  }
}

/**
 * 创建配置加载器
 */
export function createConfigLoader(configPath: string, logger: Logger): ConfigLoader {
  return new ConfigLoader(configPath, logger);
}
