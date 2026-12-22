import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { dataStore } from '../models/store.js';
import { createInitialMatch } from '../utils/scoreEngine.js';

export async function seedInitialData() {
  // 1. Seed admin user
  const existingAdmin = await dataStore.findUserByEmail(env.adminSeed.email);
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.adminSeed.password, 10);
    await dataStore.createUser({
      name: env.adminSeed.name,
      email: env.adminSeed.email,
      passwordHash,
      role: 'admin',
    });
    console.log(`[seed] Created admin user: ${env.adminSeed.email}`);
  }

  // 2. Seed demo fan user
  const existingFan = await dataStore.findUserByEmail(env.fanSeed.email);
  if (!existingFan) {
    const passwordHash = await bcrypt.hash(env.fanSeed.password, 10);
    await dataStore.createUser({
      name: env.fanSeed.name,
      email: env.fanSeed.email,
      passwordHash,
      role: 'fan',
    });
    console.log(`[seed] Created fan user: ${env.fanSeed.email}`);
  }

  // 3. Seed default always-live "demo" match
  const existingDemo = await dataStore.findMatchById('demo');
  if (!existingDemo) {
    const demoMatch = createInitialMatch({
      _id: 'demo',
      title: 'India vs Australia · Live T20',
      teamA: 'India',
      teamB: 'Australia',
      oversLimit: env.demoOversLimit,
    });
    await dataStore.upsertMatch(demoMatch);
    console.log(`[seed] Created demo match (_id: "demo", oversLimit: ${env.demoOversLimit})`);
  }
}
