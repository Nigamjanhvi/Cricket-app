import { dataStore } from '../models/store.js';

export async function listMatches() {
  return dataStore.listMatches();
}

export async function getMatchById(matchId) {
  return dataStore.findMatchById(matchId);
}

export async function getBallsSince(matchId, since = 0) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }
  return dataStore.getBallsSince(matchId, since);
}
