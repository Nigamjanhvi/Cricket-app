import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.routes.js';
import healthRoutes from './routes/health.routes.js';
import matchesRoutes from './routes/matches.routes.js';

export function createPhase1Router() {
  const api = express.Router();
  api.use('/health', healthRoutes);
  api.use('/auth', authRoutes);
  api.use('/matches', matchesRoutes);
  return api;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  if (env.corsOrigin) {
    app.use(cors({ origin: env.corsOrigin, credentials: true }));
  } else {
    app.use(cors());
  }
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createPhase1Router());
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
