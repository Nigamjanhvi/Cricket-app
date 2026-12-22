import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './src/app.js';
import { connectDatabase, disconnectDatabase } from './src/config/db.js';
import { env, isUsingEphemeralJwtSecret } from './src/config/env.js';
import { registerAiHooks } from './src/services/aiService.js';
import { matchEventBus } from './src/services/eventBus.js';
import { registerPredictionScoringHook } from './src/services/predictionService.js';
import { pubsub } from './src/services/pubsub.js';
import { seedInitialData } from './src/services/seedService.js';
import { ballSimulator } from './src/services/simulatorService.js';
import { createWebSocketHub } from './src/services/wsHub.js';

async function bootstrap() {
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

  const app = createApp();

  // Production static asset serving & SPA fallback (ignoring /api and /ws).
  const clientDistPath = path.resolve(process.cwd(), 'client/dist');
  const rootDistPath = path.resolve(process.cwd(), 'dist');
  const staticDir = fs.existsSync(clientDistPath)
    ? clientDistPath
    : fs.existsSync(rootDistPath)
      ? rootDistPath
      : null;

  if (env.nodeEnv === 'production' && staticDir) {
    app.use(express.static(staticDir));
    app.get(/^\/(?!api(?:\/|$)|ws(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wsHub = createWebSocketHub(server);

  ballSimulator.start('demo', env.simulatorIntervalMs);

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

bootstrap().catch((err) => {
  console.error('[krikbuzz] Fatal startup error:', err);
  process.exit(1);
});
