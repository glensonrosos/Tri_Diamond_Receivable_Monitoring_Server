import dotenv from 'dotenv';

dotenv.config();

const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/account_receivable_monitoring',
  jwtSecret: process.env.JWT_SECRET || 'default_secret_change_in_production',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  defaultAdmin: {
    email: process.env.DEFAULT_ADMIN_EMAIL || 'admin@example.com',
    password: process.env.DEFAULT_ADMIN_PASSWORD || 'peba@1234'
  },
  email: {
    enabled: (process.env.ENABLE_EMAIL_NOTIFICATIONS || 'true') === 'true',
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_SECURE || 'true') === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.FROM_EMAIL || process.env.SMTP_USER || ''
  },
  timezone: process.env.SERVER_TIMEZONE || 'Asia/Manila',
  readyNotificationTime: process.env.READY_NOTIFICATION_TIME || '05:00',
  dashboardUrl: process.env.DASHBOARD_URL || `${process.env.CLIENT_URL || 'http://localhost:5173'}/dashboard`
};

if (config.nodeEnv === 'production' && config.jwtSecret === 'default_secret_change_in_production') {
  console.warn('⚠️  WARNING: Using default JWT secret in production! Please set JWT_SECRET in .env');
}

export default config;
