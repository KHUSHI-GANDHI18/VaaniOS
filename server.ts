import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiApp } from './src/server/app.ts';

async function start() {
  const app = await createApiApp();
  const port = Number(process.env.PORT ?? 3000);
  const backendOnly = process.env.BACKEND_ONLY === 'true';

  if (!backendOnly) {
    if (process.env.NODE_ENV === 'production') {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`VaaniOS server listening on http://0.0.0.0:${port}`);
  });
}

start().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
