#!/usr/bin/env node
/**
 * 插件结构验证脚本
 * 检查插件文件是否完整
 */

import { existsSync } from 'fs';
import { join } from 'path';

console.log('='.repeat(60));
console.log('Agent Role Manager Plugin - Structure Verification');
console.log('='.repeat(60));
console.log();

const pluginDir = process.cwd();
const requiredFiles = [
  'index.ts',
  'package.json',
  'README.md',
  'diagnostic.ts',
  'verify-structure.js',
  'OPENCODE_TEST.md',
  'src/types.ts',
  'src/logger.ts',
  'src/config-loader.ts',
  'src/agent-registry.ts',
  'src/session-store.ts',
  'src/prompt-injector.ts',
  'src/subagent-launcher.ts',
  'src/tools.ts',
  'src/event-handlers.ts'
];

const testFiles = [
  'tests/README.md',
  'tests/package.json',
  'tests/vitest.config.ts',
  'tests/mocks/index.ts',
  'tests/unit/config-loader.test.ts',
  'tests/unit/agent-registry.test.ts',
  'tests/unit/session-store.test.ts',
  'tests/unit/prompt-injector.test.ts',
  'tests/unit/subagent-launcher.test.ts',
  'tests/unit/tools.test.ts',
  'tests/unit/event-handlers.test.ts',
  'tests/integration/integration.test.ts',
  'tests/e2e/scenarios.test.ts',
  'tests/opencode/opencode-integration.test.ts'
];

console.log('Checking plugin files...');
let pluginOk = true;
for (const file of requiredFiles) {
  const fullPath = join(pluginDir, file);
  const exists = existsSync(fullPath);
  const icon = exists ? '✓' : '✗';
  console.log(`${icon} ${file}`);
  if (!exists) pluginOk = false;
}

console.log();
console.log('Checking test files...');
let testsOk = true;
for (const file of testFiles) {
  const fullPath = join(pluginDir, file);
  const exists = existsSync(fullPath);
  const icon = exists ? '✓' : '✗';
  console.log(`${icon} ${file}`);
  if (!exists) testsOk = false;
}

console.log();
console.log('='.repeat(60));

// 检查配置文件
const configPath = join(pluginDir, '..', '..', 'config', 'agents.yaml');
console.log('Checking configuration...');
if (existsSync(configPath)) {
  console.log('✓ Configuration file exists');
} else {
  console.log('✗ Configuration file not found at:', configPath);
}

console.log();

// 检查 opencode.json
const opencodeJsonPath = join(pluginDir, '..', '..', '..', 'opencode.json');
console.log('Checking opencode.json...');
if (existsSync(opencodeJsonPath)) {
  try {
    const content = readFileSync(opencodeJsonPath, 'utf-8');
    JSON.parse(content);
    console.log('✓ opencode.json is valid');
  } catch (e) {
    console.log('✗ opencode.json is invalid:', e.message);
  }
} else {
  console.log('✗ opencode.json not found');
}

console.log();
console.log('='.repeat(60));

if (pluginOk && testsOk) {
  console.log('✓ All files are present!');
  console.log('✓ Plugin structure is complete and ready for OpenCode.');
  console.log();
  console.log('To test the plugin:');
  console.log('  1. cd tests && npm install');
  console.log('  2. npm test');
  console.log('  3. Or run in OpenCode directly');
  process.exit(0);
} else {
  console.log('✗ Some files are missing!');
  process.exit(1);
}
