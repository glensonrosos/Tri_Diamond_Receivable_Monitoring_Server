import mongoose from 'mongoose';
import User from '../models/User.js';
import config from '../config/env.js';
import connectDatabase from '../config/database.js';

const createAdminUser = async () => {
  try {
    await connectDatabase();

    const existingAdmin = await User.findOne({ email: config.defaultAdmin.email });

    if (existingAdmin) {
      console.log('');
      console.log('⚠️  Admin user already exists:');
      console.log(`   Email: ${existingAdmin.email}`);
      console.log(`   Name: ${existingAdmin.firstName} ${existingAdmin.lastName}`);
      console.log(`   Role: ${existingAdmin.role}`);
      console.log('');
      process.exit(0);
    }

    const adminUser = new User({
      firstName: 'Admin',
      lastName: 'User',
      email: config.defaultAdmin.email,
      password: config.defaultAdmin.password,
      role: 'Admin',
      isActive: true
    });

    await adminUser.save();

    console.log('');
    console.log('✅ Admin user created successfully!');
    console.log('');
    console.log('   Login Credentials:');
    console.log('   ==================');
    console.log(`   Email:    ${config.defaultAdmin.email}`);
    console.log(`   Password: ${config.defaultAdmin.password}`);
    console.log('   ==================');
    console.log('');
    console.log('⚠️  Please change the password after first login!');
    console.log('');

    process.exit(0);
  } catch (error) {
    console.error('❌ Error creating admin user:', error.message);
    process.exit(1);
  }
};

createAdminUser();
