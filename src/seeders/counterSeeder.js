import mongoose from 'mongoose';
import config from '../config/env.js';
import Counter from '../models/Counter.js';

const seedCounter = async () => {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('✅ Connected to MongoDB');
    
    const existingCounter = await Counter.findOne({ name: 'ciNumber' });
    
    if (existingCounter) {
      console.log(`ℹ️  CI Number counter already exists with value: ${existingCounter.value}`);
    } else {
      const counter = new Counter({
        name: 'ciNumber',
        value: 10000
      });
      
      await counter.save();
      console.log('✅ CI Number counter initialized to 10000');
    }
    
    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding counter:', error);
    process.exit(1);
  }
};

seedCounter();
