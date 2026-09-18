import mongoose from 'mongoose';
import config from '../config/env.js';
import Deduction from '../models/Deduction.js';

const clearDeductions = async () => {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('✅ Connected to MongoDB');

    const result = await Deduction.deleteMany({});
    console.log(`🗑️  Deleted ${result.deletedCount} deduction(s)`);

    console.log('✅ Deductions cleared successfully');
    console.log('');
    console.log('You can now create new deductions with multiple buyers.');
    
    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error clearing deductions:', error);
    process.exit(1);
  }
};

clearDeductions();
