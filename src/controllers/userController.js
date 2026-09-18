import User from '../models/User.js';
import config from '../config/env.js';

export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find()
      .select('-password')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: {
        users
      }
    });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve users'
    });
  }
};

export const toggleEmailNotifications = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.emailNotificationsEnabled = !user.emailNotificationsEnabled;
    user.updatedBy = req.user._id;
    await user.save();

    const userResponse = user.toJSON();

    res.json({
      success: true,
      message: `Email notifications ${user.emailNotificationsEnabled ? 'enabled' : 'disabled'} successfully`,
      data: { user: userResponse }
    });
  } catch (error) {
    console.error('Toggle user email notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update email notification setting'
    });
  }
};

export const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: {
        user
      }
    });
  } catch (error) {
    console.error('Get user by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve user'
    });
  }
};

export const createUser = async (req, res) => {
  try {
    const { firstName, lastName, email, role } = req.body;

    if (!firstName || !lastName || !email || !role) {
      return res.status(400).json({
        success: false,
        message: 'First name, last name, email, and role are required'
      });
    }

    if (!['Admin', 'Logistics', 'Accounting'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role. Must be Admin, Logistics, or Accounting'
      });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email address is already registered'
      });
    }

    const user = new User({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.toLowerCase().trim(),
      password: config.defaultAdmin.password,
      role,
      isActive: true,
      createdBy: req.user._id
    });

    await user.save();

    const userResponse = user.toJSON();

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: {
        user: userResponse
      }
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create user'
    });
  }
};

export const updateUser = async (req, res) => {
  try {
    const { firstName, lastName, email, role } = req.body;

    if (!firstName || !lastName || !email || !role) {
      return res.status(400).json({
        success: false,
        message: 'First name, last name, email, and role are required'
      });
    }

    if (!['Admin', 'Logistics', 'Accounting'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role. Must be Admin, Logistics, or Accounting'
      });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const emailExists = await User.findOne({
      email: email.toLowerCase(),
      _id: { $ne: req.params.id }
    });

    if (emailExists) {
      return res.status(400).json({
        success: false,
        message: 'Email address is already in use by another user'
      });
    }

    user.firstName = firstName.trim();
    user.lastName = lastName.trim();
    user.email = email.toLowerCase().trim();
    user.role = role;
    user.updatedBy = req.user._id;

    await user.save();

    const userResponse = user.toJSON();

    res.json({
      success: true,
      message: 'User updated successfully',
      data: {
        user: userResponse
      }
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user'
    });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own account'
      });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user'
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.password = config.defaultAdmin.password;
    user.updatedBy = req.user._id;
    await user.save();

    res.json({
      success: true,
      message: `Password reset to default (${config.defaultAdmin.password})`
    });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reset password'
    });
  }
};

export const toggleUserStatus = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot deactivate your own account'
      });
    }

    user.isActive = !user.isActive;
    user.updatedBy = req.user._id;
    await user.save();

    const userResponse = user.toJSON();

    res.json({
      success: true,
      message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        user: userResponse
      }
    });
  } catch (error) {
    console.error('Toggle user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user status'
    });
  }
};
