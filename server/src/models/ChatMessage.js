import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 300 },
    createdAt: { type: Date, default: Date.now, required: true },
  },
  {
    versionKey: false,
  },
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

export const ChatMessage =
  mongoose.models.KrikbuzzChatMessage ||
  mongoose.model('KrikbuzzChatMessage', chatMessageSchema, 'chat_messages');
