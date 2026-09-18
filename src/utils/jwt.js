import jwt from 'jsonwebtoken';
import config from '../config/env.js';

export const generateToken = (userId, email, role) => {
  const payload = {
    userId,
    email,
    role
  };

  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: '24h'
  });
};

export const verifyToken = (token) => {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
};
