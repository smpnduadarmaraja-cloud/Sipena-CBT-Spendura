import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { ENV } from './server/config/env.ts';
import apiRouter from './server/routes/api.ts';

async function startServer() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Mount REST API
  app.use('/api', apiRouter);

  if (ENV.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(ENV.PORT, '0.0.0.0', () => {
    console.log(
      `SIPENA CBT Server running on http://0.0.0.0:${ENV.PORT} (${ENV.NODE_ENV}) — SMP Negeri 2 Darmaraja`
    );
  });
}

startServer();
