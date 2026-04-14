const app = require('../src/index.js');

describe('企业API单元测试', () => {
  describe('validateContactForm 函数', () => {
    const validateContactForm = app.validateContactForm || require('../src/index.js').validateContactForm;
    
    it('有效数据应该返回空数组', () => {
      const result = validateContactForm({
        name: '张三',
        email: 'test@example.com',
        message: '这是测试留言内容，至少10个字符'
      });
      expect(result).toEqual([]);
    });

    it('姓名太短应该返回错误', () => {
      const result = validateContactForm({
        name: '张',
        email: 'test@example.com',
        message: '这是测试留言内容'
      });
      expect(result.length).toBeGreaterThan(0);
    });

    it('邮箱格式错误应该返回错误', () => {
      const result = validateContactForm({
        name: '张三',
        email: 'invalid-email',
        message: '这是测试留言内容'
      });
      expect(result.some(e => e.includes('邮箱'))).toBe(true);
    });

    it('留言太短应该返回错误', () => {
      const result = validateContactForm({
        name: '张三',
        email: 'test@example.com',
        message: '短'
      });
      expect(result.some(e => e.includes('留言'))).toBe(true);
    });

    it('缺少字段应该返回错误', () => {
      const result = validateContactForm({});
      expect(result.length).toBe(3);
    });
  });

  describe('validateEmail 函数', () => {
    const validateEmail = app.validateEmail || require('../src/index.js').validateEmail;
    
    it('正确邮箱应该返回true', () => {
      expect(validateEmail('test@example.com')).toBe(true);
    });

    it('错误邮箱应该返回false', () => {
      expect(validateEmail('invalid')).toBe(false);
    });
  });

  describe('公司信息测试', () => {
    const companyInfo = app.companyInfo || require('../src/index.js').companyInfo;
    
    it('公司名称应该正确', () => {
      expect(companyInfo.name).toBe('ABC公司');
    });

    it('服务数量应该为3', () => {
      expect(companyInfo.services.length).toBe(3);
    });

    it('价值观数量应该为3', () => {
      expect(companyInfo.values.length).toBe(3);
    });
  });
});