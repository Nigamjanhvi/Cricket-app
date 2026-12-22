import bcrypt from 'bcryptjs';
import { signToken } from '../middleware/auth.js';
import { dataStore } from '../models/store.js';

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export async function signupUser({ name, email, password }) {
  const existing = await dataStore.findUserByEmail(email);
  if (existing) {
    const err = new Error('An account with this email already exists');
    err.statusCode = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  // Always assign role "fan" on public signup regardless of request payload.
  const user = await dataStore.createUser({
    name,
    email,
    passwordHash,
    role: 'fan',
  });

  const safeUser = sanitizeUser(user);
  const token = signToken(safeUser);
  return { token, user: safeUser };
}

export async function loginUser({ email, password }) {
  const user = await dataStore.findUserByEmail(email);
  if (!user) {
    const err = new Error('Invalid email or password');
    err.statusCode = 401;
    throw err;
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    const err = new Error('Invalid email or password');
    err.statusCode = 401;
    throw err;
  }

  const safeUser = sanitizeUser(user);
  const token = signToken(safeUser);
  return { token, user: safeUser };
}
