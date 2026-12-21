import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { closePool, query } from './pool.js';

const SALT_ROUNDS = 10;

async function seedAdmin() {
  const email = env.adminEmail.trim().toLowerCase();
  const password = env.adminPassword;
  const name = env.adminName.trim() || 'Admin';

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash,
           role = 'admin'
     RETURNING id, name, email, role`,
    [name, email, passwordHash],
  );

  console.log('Admin account ready:', rows[0]);
}

seedAdmin()
  .catch((err) => {
    console.error('Failed to seed admin:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
