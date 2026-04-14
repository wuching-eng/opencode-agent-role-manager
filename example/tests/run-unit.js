const validateContactForm = (data) => {
  const errors = [];
  
  if (!data.name || typeof data.name !== 'string' || data.name.trim().length < 2) {
    errors.push('姓名必须至少2个字符');
  }
  
  if (!data.email || typeof data.email !== 'string') {
    errors.push('邮箱是必填项');
  } else {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.email)) {
      errors.push('邮箱格式不正确');
    }
  }
  
  if (!data.message || typeof data.message !== 'string' || data.message.trim().length < 10) {
    errors.push('留言必须至少10个字符');
  }
  
  return errors;
};

const validateEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

const companyInfo = {
  name: 'ABC公司',
  established: '2007',
  description: '专注企业解决方案19年',
  address: '北京市朝阳区建国路88号',
  phone: '010-12345678',
  email: 'info@abc-company.com',
  services: [
    { id: 1, title: '企业咨询服务', description: '专业的企业管理咨询服务' },
    { id: 2, title: '数字化解决方案', description: '提供数字化转型服务' },
    { id: 3, title: 'IT外包服务', description: '专业的IT团队技术支持' }
  ],
  values: [
    { id: 1, title: '创新', description: '持续创新' },
    { id: 2, title: '诚信', description: '诚实守信' },
    { id: 3, title: '卓越', description: '追求卓越' }
  ]
};

console.log('=== 企业API单元测试 ===\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('✓ ' + name);
    passed++;
  } catch (e) {
    console.log('✗ ' + name + ': ' + e.message);
    failed++;
  }
}

function expect(actual) {
  return {
    toBe: (expected) => {
      if (actual !== expected) throw new Error('Expected ' + expected + ', got ' + actual);
    },
    toEqual: (expected) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Mismatch');
    },
    toBeGreaterThan: (expected) => {
      if (!(actual > expected)) throw new Error('Expected ' + actual + ' > ' + expected);
    },
    toBeTruthy: () => {
      if (!actual) throw new Error('Expected truthy');
    }
  };
}

console.log('--- validateContactForm 测试 ---');

test('有效数据应该返回空数组', () => {
  const result = validateContactForm({
    name: '张三',
    email: 'test@example.com',
    message: '这是测试留言内容，至少10个字符'
  });
  expect(result.length).toBe(0);
});

test('姓名太短应该返回错误', () => {
  const result = validateContactForm({ name: '张', email: 'test@example.com', message: '这是测试留言内容' });
  expect(result.length).toBeGreaterThan(0);
});

test('邮箱格式错误应该返回错误', () => {
  const result = validateContactForm({ name: '张三', email: 'invalid-email', message: '这是测试留言内容' });
  expect(result.some(e => e.includes('邮箱'))).toBeTruthy();
});

test('留言太短应该返回错误', () => {
  const result = validateContactForm({ name: '张三', email: 'test@example.com', message: '短' });
  expect(result.some(e => e.includes('留言'))).toBeTruthy();
});

test('缺少字段应该返回错误', () => {
  const result = validateContactForm({});
  expect(result.length).toBeGreaterThan(0);
});

console.log('\n--- validateEmail 测试 ---');

test('正确邮箱应该返回true', () => {
  expect(validateEmail('test@example.com')).toBe(true);
});

test('错误邮箱应该返回false', () => {
  expect(validateEmail('invalid')).toBe(false);
});

console.log('\n--- 公司信息测试 ---');

test('公司名称应该正确', () => {
  expect(companyInfo.name).toBe('ABC公司');
});

test('服务数量应该为3', () => {
  expect(companyInfo.services.length).toBe(3);
});

test('价值观数量应该为3', () => {
  expect(companyInfo.values.length).toBe(3);
});

console.log('\n=== 测试结果: ' + passed + ' 通过, ' + failed + ' 失败 ===');
process.exit(failed > 0 ? 1 : 0);