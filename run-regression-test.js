const fs = require('fs');
const path = require('path');

// Regression tests
const srcDir = path.join(__dirname, '.opencode/plugins/agent-role-manager/src');
const errors = [];

// Test 1: Required core files exist
const requiredFiles = [
  'core/opencode-client.ts',
  'core/session-manager.ts',
  'core/event-bus.ts',
  'core/session-monitor.ts'
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(srcDir, file))) {
    errors.push('Missing: ' + file);
  }
}

// Test 2: Required workflow files exist
const workflowFiles = [
  'workflow/index.ts',
  'workflow/workflow-engine.ts',
  'workflow/workflow-loader.ts',
  'workflow/workflow-persistence.ts',
  'workflow/workflow-visualizer.ts',
  'workflow/agent-orchestrator.ts',
  'workflow/workflow-executor.ts'
];

for (const file of workflowFiles) {
  if (!fs.existsSync(path.join(srcDir, file))) {
    errors.push('Missing: ' + file);
  }
}

// Test 3: New workflow file exists
const newWorkflowPath = path.join(__dirname, '.opencode/workflows/plugin-iteration.json');
if (!fs.existsSync(newWorkflowPath)) {
  errors.push('Missing: plugin-iteration.json');
}

// Test 4: Check opencode.json is valid
const opencodePath = path.join(__dirname, 'opencode.json');
try {
  const opencodeContent = fs.readFileSync(opencodePath, 'utf-8');
  const opencode = JSON.parse(opencodeContent);
  
  // Check plugin-coder and plugin-tester exist
  if (!opencode.agent['plugin-coder']) {
    errors.push('Missing agent: plugin-coder in opencode.json');
  }
  if (!opencode.agent['plugin-tester']) {
    errors.push('Missing agent: plugin-tester in opencode.json');
  }
} catch (e) {
  errors.push('Invalid opencode.json: ' + e.message);
}

// Test 5: Check agents.json
const agentsPath = path.join(__dirname, '.opencode/config/agents.json');
try {
  const agentsContent = fs.readFileSync(agentsPath, 'utf-8');
  const agents = JSON.parse(agentsContent);
  
  if (!agents.agents['plugin-coder']) {
    errors.push('Missing agent: plugin-coder in agents.json');
  }
  if (!agents.agents['plugin-tester']) {
    errors.push('Missing agent: plugin-tester in agents.json');
  }
} catch (e) {
  errors.push('Invalid agents.json: ' + e.message);
}

// Results
if (errors.length > 0) {
  console.log('REGRESSION TEST FAILED');
  console.log('Errors:');
  errors.forEach(e => console.log('  - ' + e));
  process.exit(1);
} else {
  console.log('REGRESSION TEST PASSED');
  console.log('All checks passed:');
  console.log('  - Core files: ' + requiredFiles.length + ' OK');
  console.log('  - Workflow files: ' + workflowFiles.length + ' OK');
  console.log('  - New workflow: plugin-iteration.json OK');
  console.log('  - opencode.json: Valid with plugin-coder and plugin-tester');
  console.log('  - agents.json: Valid with plugin-coder and plugin-tester');
}
