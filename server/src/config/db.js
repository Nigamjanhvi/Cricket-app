import mongoose from 'mongoose';
import { env } from './env.js';

let activeMode = 'memory';

export async function connectDatabase() {
  if (env.mongoUri) {
    try {
      await mongoose.connect(env.mongoUri, {
        serverSelectionTimeoutMS: 4000,
      });
      activeMode = 'mongodb';
      console.log('[db] Connected to MongoDB via Mongoose');
      return activeMode;
    } catch (err) {
      console.warn(
        `[db] MongoDB unreachable (${err.message}); falling back to in-memory store`,
      );
    }
  } else {
    console.log('[db] MONGODB_URI not set; running with in-memory store');
  }

  activeMode = 'memory';
  return activeMode;
}

export function getDatabaseMode() {
  return activeMode;
}

export function isMongoConnected() {
  return activeMode === 'mongodb' && mongoose.connection.readyState === 1;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
