import { dataStore } from '../models/store.js';
import { moderateChatMessage } from './moderationService.js';
import { pubsub } from './pubsub.js';

export async function listRecentChat(matchId, limit = 50) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }
  return dataStore.getRecentChatMessages(matchId, limit);
}

export async function postModeratedChat({ matchId, user, text }) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }

  const cleanText = String(text ?? '').trim();
  if (!cleanText || cleanText.length > 300) {
    const err = new Error('Message text must be between 1 and 300 characters.');
    err.statusCode = 400;
    throw err;
  }

  const moderation = await moderateChatMessage(cleanText);
  if (!moderation.allowed) {
    const err = new Error('Message blocked by moderation');
    err.statusCode = 422;
    err.payload = {
      error: 'Message blocked by moderation',
      reason: moderation.reason,
    };
    throw err;
  }

  const message = await dataStore.createChatMessage({
    matchId,
    userId: user.id,
    userName: user.name,
    text: cleanText,
    createdAt: new Date(),
  });

  await pubsub.publish(matchId, {
    type: 'chat',
    data: message,
  });

  return message;
}
