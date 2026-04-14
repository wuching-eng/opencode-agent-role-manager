const http = require('http');

const makeRequest = (options, body = null) => {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
};

async function runTests() {
  console.log('=== 企业API功能测试 ===\n');
  
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log('✓ ' + name);
      passed++;
    } catch (e) {
      console.log('✗ ' + name + ': ' + e.message);
      failed++;
    }
  }

  console.log('--- GET /api/company ---');
  
  await test('应该返回公司信息', async () => {
    const res = await makeRequest({ hostname: 'localhost', port: 3000, path: '/api/company', method: 'GET' });
    if (res.status !== 200) throw new Error('Status is ' + res.status);
    if (!res.data.success) throw new Error('Success is false');
    if (res.data.data.name !== 'ABC公司') throw new Error('Company name mismatch');
  });

  await test('应该包含服务列表', async () => {
    const res = await makeRequest({ hostname: 'localhost', port: 3000, path: '/api/company', method: 'GET' });
    if (!res.data.data.services) throw new Error('No services');
  });

  console.log('\n--- GET /api/company/services ---');

  await test('应该返回服务列表', async () => {
    const res = await makeRequest({ hostname: 'localhost', port: 3000, path: '/api/company/services', method: 'GET' });
    if (res.status !== 200) throw new Error('Status is ' + res.status);
    if (!Array.isArray(res.data.data)) throw new Error('Not an array');
  });

  console.log('\n--- POST /api/contact ---');

  await test('成功提交应该返回201', async () => {
    const res = await makeRequest(
      { hostname: 'localhost', port: 3000, path: '/api/contact', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      { name: '张三', email: 'test@example.com', message: '这是测试留言内容，至少10个字符' }
    );
    if (res.status !== 201) throw new Error('Status is ' + res.status);
  });

  await test('姓名太短应该返回400', async () => {
    const res = await makeRequest(
      { hostname: 'localhost', port: 3000, path: '/api/contact', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      { name: '张', email: 'test@example.com', message: '这是测试留言内容' }
    );
    if (res.status !== 400) throw new Error('Status is ' + res.status);
  });

  await test('邮箱格式错误应该返回400', async () => {
    const res = await makeRequest(
      { hostname: 'localhost', port: 3000, path: '/api/contact', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      { name: '张三', email: 'invalid-email', message: '这是测试留言内容' }
    );
    if (res.status !== 400) throw new Error('Status is ' + res.status);
  });

  await test('留言太短应该返回400', async () => {
    const res = await makeRequest(
      { hostname: 'localhost', port: 3000, path: '/api/contact', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      { name: '张三', email: 'test@example.com', message: '短' }
    );
    if (res.status !== 400) throw new Error('Status is ' + res.status);
  });

  await test('缺少字段应该返回400', async () => {
    const res = await makeRequest(
      { hostname: 'localhost', port: 3000, path: '/api/contact', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      {}
    );
    if (res.status !== 400) throw new Error('Status is ' + res.status);
  });

  console.log('\n--- GET /api/contact ---');

  await test('应该返回留言列表', async () => {
    const res = await makeRequest({ hostname: 'localhost', port: 3000, path: '/api/contact', method: 'GET' });
    if (res.status !== 200) throw new Error('Status is ' + res.status);
    if (!Array.isArray(res.data.data)) throw new Error('Not an array');
  });

  console.log('\n--- 404 测试 ---');

  await test('不存在的路由应该返回404', async () => {
    const res = await makeRequest({ hostname: 'localhost', port: 3000, path: '/api/nonexistent', method: 'GET' });
    if (res.status !== 404) throw new Error('Status is ' + res.status);
  });

  console.log('\n=== 测试结果: ' + passed + ' 通过, ' + failed + ' 失败 ===');
}

runTests().catch(e => {
  console.error('测试失败:', e.message);
  process.exit(1);
});