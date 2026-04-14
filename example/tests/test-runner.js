const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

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
  services: [
    { id: 1, title: '企业咨询服务', description: '专业的企业管理咨询服务' },
    { id: 2, title: '数字化解决方案', description: '提供全方位的数字化转型服务' },
    { id: 3, title: 'IT外包服务', description: '专业的IT团队为您提供全方位的技术支持' }
  ],
  values: [
    { id: 1, title: '创新', description: '持续创新，引领行业发展' },
    { id: 2, title: '诚信', description: '诚实守信，共创双赢' },
    { id: 3, title: '卓越', description: '追求卓越，创造价值' }
  ]
};

const contacts = [];

app.get('/api/company', (req, res) => {
  res.json({ success: true, data: companyInfo });
});

app.get('/api/company/services', (req, res) => {
  res.json({ success: true, data: companyInfo.services });
});

app.get('/api/company/values', (req, res) => {
  res.json({ success: true, data: companyInfo.values });
});

app.post('/api/contact', (req, res) => {
  const { name, email, message } = req.body;
  const errors = validateContactForm({ name, email, message });
  
  if (errors.length > 0) {
    return res.status(400).json({ success: false, errors });
  }
  
  const contact = {
    id: contacts.length + 1,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    message: message.trim(),
    createdAt: new Date().toISOString()
  };
  
  contacts.push(contact);
  res.status(201).json({ success: true, message: '留言已收到', data: { id: contact.id, createdAt: contact.createdAt } });
});

app.get('/api/contact', (req, res) => {
  res.json({ success: true, data: contacts });
});

app.use((req, res) => {
  res.status(404).json({ success: false, error: '请求的路由不存在' });
});

module.exports = { app, validateContactForm, validateEmail, companyInfo };