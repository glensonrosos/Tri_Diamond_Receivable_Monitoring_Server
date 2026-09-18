import express from 'express';
import cors from 'cors';
import config from './config/env.js';
import connectDatabase from './config/database.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import buyerRoutes from './routes/buyerRoutes.js';
import deductionRoutes from './routes/deductionRoutes.js';
import ciRoutes from './routes/ciRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { exportDeductions } from './controllers/reportController.js';
import { authenticateToken } from './middleware/auth.js';
import { autoNotifyReady } from './controllers/notificationController.js';

const app = express();

// Middleware
app.use(cors({
  origin: config.clientUrl,
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check route
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'Account Receivable Monitoring API is running',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv
  });
});

// Test route
app.get('/api/test', (req, res) => {
  res.json({
    message: 'Server is working correctly',
    database: 'Connected to MongoDB',
    cors: 'Enabled',
    clientUrl: config.clientUrl
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/buyers', buyerRoutes);
app.use('/api/deductions', deductionRoutes);
app.use('/api/ci', ciRoutes);
app.use('/api/notifications', notificationRoutes);

// Reports
app.get('/api/reports/deductions/export', authenticateToken, exportDeductions);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error',
    ...(config.nodeEnv === 'development' && { stack: err.stack })
  });
});

// Connect to database and start server
const startServer = async () => {
  try {
    await connectDatabase();
    
    app.listen(config.port, '0.0.0.0', () => {
      console.log('');
      console.log('🚀 ============================================');
      console.log(`   Account Receivable Monitoring Server`);
      console.log('   ============================================');
      console.log(`   Environment: ${config.nodeEnv}`);
      console.log(`   Server URL:  http://localhost:${config.port}`);
      console.log(`   Client URL:  ${config.clientUrl}`);
      console.log(`   API Health:  http://localhost:${config.port}/api/health`);
      console.log('   ============================================');
      console.log('');
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

// Scheduler to auto-send notifications (0 -> >0, once/day rule enforced inside)
if (config.email.enabled && !global.__notifyReadyInterval) {
  const interval = Number(config.notifyIntervalMs || 3600000);
  global.__notifyReadyInterval = setInterval(() => {
    try {
      autoNotifyReady();
    } catch (e) {
      console.error('Scheduler notify error:', e);
    }
  }, interval);
}

export default app;
