import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { createPhase1Router } from './server/src/app.js';
import { connectDatabase, disconnectDatabase } from './server/src/config/db.js';
import { env, isUsingEphemeralJwtSecret } from './server/src/config/env.js';
import { errorHandler } from './server/src/middleware/errorHandler.js';
import { registerAiHooks } from './server/src/services/aiService.js';
import { matchEventBus } from './server/src/services/eventBus.js';
import { registerPredictionScoringHook } from './server/src/services/predictionService.js';
import { pubsub } from './server/src/services/pubsub.js';
import { seedInitialData } from './server/src/services/seedService.js';
import { ballSimulator } from './server/src/services/simulatorService.js';
import { createWebSocketHub } from './server/src/services/wsHub.js';

async function startServer(): Promise<void> {
  if (isUsingEphemeralJwtSecret()) {
    console.warn('[auth] JWT_SECRET not set; using ephemeral runtime key (tokens reset on restart)');
  }

  await connectDatabase();
  await pubsub.init();
  await seedInitialData();
  registerPredictionScoringHook();
  registerAiHooks();

  matchEventBus.on('innings:switch', ({ matchId, firstInningsScore, target }) => {
    console.log(`[sim:${matchId}] Innings 1 ended at ${firstInningsScore}. Target: ${target}`);
  });
  matchEventBus.on('match:looped', ({ matchId, resultSummary }) => {
    console.log(`[sim:${matchId}] Match finished (${resultSummary}). Looping demo match.`);
  });

  const app = express();
  app.set('trust proxy', 1);
  app.use(env.corsOrigin ? cors({ origin: env.corsOrigin, credentials: true }) : cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createPhase1Router());

  const server = http.createServer(app);
  const wsHub = createWebSocketHub(server);

  ballSimulator.start('demo', env.simulatorIntervalMs);

  if (env.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  server.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[krikbuzz] Server listening on http://localhost:${env.port} (WS /ws, pubsub: ${pubsub.getMode()})`,
    );
  });

  const shutdown = async () => {
    ballSimulator.stopAll();
    wsHub.close();
    server.close();
    await pubsub.close();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[krikbuzz] Fatal startup error:', err);
  process.exit(1);
});
