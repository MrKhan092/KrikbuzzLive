import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

function getSecret() {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not set. Add it to server/.env.');
  }
  return env.jwtSecret;
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    getSecret(),
    { expiresIn: env.jwtExpiresIn },
  );
}

export function verifyToken(token) {
  return jwt.verify(token, getSecret());
}
