/**
 * 企业网站 API 服务
 * 
 * 提供RESTful API端点用于企业网站的后端数据交互
 * 
 * Endpoints:
 * - GET  /api/company        - 获取企业信息
 * - GET  /api/services       - 获取服务列表
 * - POST /api/contact        - 提交联系方式表单
 * - GET  /api/health         - 健康检查
 */

const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

/**
 * @api {GET} /api/health 健康检查
 * @apiDescription 检查API服务是否正常运行
 * @apiSuccess {number} status 状态码
 * @apiSuccess {string} message 状态信息
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

/**
 * @api {GET} /api/company 获取企业信息
 * @apiDescription 获取企业基本信息
 * @apiSuccess {object} data 企业信息对象
 */
app.get('/api/company', (req, res) => {
  res.json({
    success: true,
    data: {
      name: 'ABC公司',
      founded: 2007,
      description: '成立于2007年，专注于为企业提供全方位的解决方案',
      location: '中国',
      employeeCount: '100-500人',
      services: ['企业咨询', '数据分析', '数字化转型']
    }
  });
});

/**
 * @api {GET} /api/services 获取服务列表
 * @apiDescription 获取企业提供的服务列表
 * @apiSuccess {array} data 服务项目数组
 */
app.get('/api/services', (req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: 1,
        name: '企业咨询',
        description: '专业的企业管理咨询服务，帮助企业优化流程、提升效率',
        icon: '💼'
      },
      {
        id: 2,
        name: '数据分析',
        description: '基于大数据为企业提供精准的市场分析和决策支持',
        icon: '📊'
      },
      {
        id: 3,
        name: '数字化转型',
        description: '帮助企业实现数字化转型，提升核心竞争力',
        icon: '🚀'
      }
    ]
  });
});

/**
 * 验证联系表单数据
 * @param {object} data 表单数据
 * @returns {object} 验证结果 {valid: boolean, errors: array}
 */
function validateContactForm(data) {
  const errors = [];
  
  if (!data.name || typeof data.name !== 'string' || data.name.trim().length < 2) {
    errors.push('姓名不能少于2个字符');
  }
  
  if (!data.email || typeof data.email !== 'string') {
    errors.push('邮箱为必填项');
  } else {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.email)) {
      errors.push('邮箱格式无效');
    }
  }
  
  if (!data.message || typeof data.message !== 'string' || data.message.trim().length < 10) {
    errors.push('消息不能少于10个字符');
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * @api {POST} /api/contact 提交联系方式
 * @apiBody {string} name 姓名
 * @apiBody {string} email 邮箱
 * @apiBody {string} phone 电话(可选)
 * @apiBody {string} message 留言内容
 * @apiSuccess {boolean} success 是否成功
 * @apiSuccess {object} data 提交结果
 * @apiError 400 数据验证失败
 */
app.post('/api/contact', (req, res) => {
  const validation = validateContactForm(req.body);
  
  if (!validation.valid) {
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: validation.errors
    });
  }
  
  const { name, email, phone, message } = req.body;
  
  console.log('收到联系表单提交:', { name, email, phone, message: message.substring(0, 50) + '...' });
  
  res.json({
    success: true,
    data: {
      id: Date.now(),
      name,
      email,
      message: '感谢您的留言，我们会尽快与您联系',
      submittedAt: new Date().toISOString()
    }
  });
});

/**
 * 404 处理
 */
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    path: req.path
  });
});

/**
 * 全局错误处理
 */
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  });
});

app.listen(PORT, () => {
  console.log(`API Server running on http://localhost:${PORT}`);
  console.log('Available endpoints:');
  console.log('  GET  /api/health    - Health check');
  console.log('  GET  /api/company  - Company info');
  console.log('  GET  /api/services - Services list');
  console.log('  POST /api/contact - Submit contact form');
});

module.exports = app;