import crypto from 'node:crypto';
import 'dotenv/config';

const generatedFallbackJwtSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  port: Number.parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  mongoUri: (process.env.MONGODB_URI ?? '').trim(),
  jwtSecret: (process.env.JWT_SECRET ?? '').trim() || generatedFallbackJwtSecret,
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN ?? '7d').trim(),
  simulatorIntervalMs: Math.max(
    1000,
    Number.parseInt(process.env.SIMULATOR_INTERVAL_MS ?? '3000', 10) || 3000,
  ),
  demoOversLimit: Math.max(
    1,
    Number.parseInt(process.env.DEMO_OVERS_LIMIT ?? '5', 10) || 5,
  ),
  corsOrigin: (process.env.CORS_ORIGIN ?? '').trim(),
  adminSeed: {
    name: (process.env.SEED_ADMIN_NAME ?? 'Match Admin').trim(),
    email: (process.env.SEED_ADMIN_EMAIL ?? 'admin@krikbuzz.live').trim().toLowerCase(),
    password: process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123',
  },
  fanSeed: {
    name: (process.env.SEED_FAN_NAME ?? 'Demo Fan').trim(),
    email: (process.env.SEED_FAN_EMAIL ?? 'fan@krikbuzz.live').trim().toLowerCase(),
    password: process.env.SEED_FAN_PASSWORD ?? 'Fan@123',
  },
};

export function isUsingEphemeralJwtSecret() {
  return !(process.env.JWT_SECRET ?? '').trim();
}
