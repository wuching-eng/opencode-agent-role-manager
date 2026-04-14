import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const BASE_URL = 'http://localhost:3000';

describe('企业API功能测试', () => {
  let app;
  let server;

  beforeAll(async () => {
    const express = await import('express');
    const cors = await import('cors');
    
    app = express.default();
    app.use(cors.default());
    app.use(express.default.json());
  });

  describe('GET /api/company', () => {
    it('应该返回公司信息', async () => {
      const response = await fetch(`${BASE_URL}/api/company`);
      const data = await response.json();
      
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.name).toBe('ABC公司');
      expect(data.data.services).toBeDefined();
      expect(data.data.values).toBeDefined();
    });
  });

  describe('GET /api/company/services', () => {
    it('应该返回服务列表', async () => {
      const response = await fetch(`${BASE_URL}/api/company/services`);
      const data = await response.json();
      
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(Array.isArray(data.data)).toBe(true);
      expect(data.data.length).toBeGreaterThan(0);
    });
  });

  describe('GET /api/company/values', () => {
    it('应该返回核心价值观', async () => {
      const response = await fetch(`${BASE_URL}/api/company/values`);
      const data = await response.json();
      
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(Array.isArray(data.data)).toBe(true);
    });
  });

  describe('POST /api/contact', () => {
    it('成功提交表单应该返回201', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '张三',
          email: 'test@example.com',
          message: '这是一个测试留言内容，至少10个字符'
        })
      });
      
      const data = await response.json();
      expect(response.status).toBe(201);
      expect(data.success).toBe(true);
    });

    it('姓名太短应该返回400', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '张',
          email: 'test@example.com',
          message: '这是测试留言内容'
        })
      });
      
      expect(response.status).toBe(400);
    });

    it('邮箱格式错误应该返回400', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '张三',
          email: 'invalid-email',
          message: '这是测试留言内容'
        })
      });
      
      expect(response.status).toBe(400);
    });

    it('留言内容太短应该返回400', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '张三',
          email: 'test@example.com',
          message: '短'
        })
      });
      
      expect(response.status).toBe(400);
    });

    it('缺少必填字段应该返回400', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      
      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/contact', () => {
    it('应该返回所有留言', async () => {
      const response = await fetch(`${BASE_URL}/api/contact`);
      const data = await response.json();
      
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(Array.isArray(data.data)).toBe(true);
    });
  });

  describe('错误路由测试', () => {
    it('不存在的路由应该返回404', async () => {
      const response = await fetch(`${BASE_URL}/api/nonexistent`);
      expect(response.status).toBe(404);
    });
  });
});