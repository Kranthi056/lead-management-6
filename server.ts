import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { prisma } from './server/lib/prisma.ts';
import { ensureAppSettings } from './prisma/seed.ts';
import { productService } from './server/services/productService.ts';
import { columnConfigService } from './server/services/columnConfigService.ts';
import { apiRouter } from './server/routes/api.ts';
import { authRouter } from './server/routes/auth.ts';
import { usersRouter } from './server/routes/users.ts';
import { sheetsRouter } from './server/routes/sheets.ts';
import { importsRouter } from './server/routes/imports.ts';
import { templatesRouter } from './server/routes/templates.ts';
import { columnsRouter } from './server/routes/columns.ts';
import { executiveRouter } from './server/routes/executive.ts';
import { manualSheetsRouter } from './server/routes/manualSheets.ts';
import { followUpsRouter } from './server/routes/followUps.ts';
import { activitiesRouter } from './server/routes/activities.ts';
import { scheduleRouter } from './server/routes/schedule.ts';
import { performanceRouter } from './server/routes/performance.ts';
import { allocationsRouter } from './server/routes/allocations.ts';
import { verifyCsrf } from './server/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());
  app.use('/api', verifyCsrf);

  // Ensure base configuration dropdown values & Product rows exist without inserting demo records
  await ensureAppSettings(prisma);
  await productService.ensureProductsSynced();
  await columnConfigService.ensureCoreColumns();

  app.use('/api/auth', authRouter);
  app.use('/api/sheets', sheetsRouter);
  app.use('/api/imports', importsRouter);
  app.use('/api/templates', templatesRouter);
  app.use('/api/columns', columnsRouter);
  app.use('/api/executive', executiveRouter);
  app.use('/api/manual-sheets', manualSheetsRouter);
  app.use('/api/follow-ups', followUpsRouter);
  app.use('/api/activities', activitiesRouter);
  app.use('/api/schedule', scheduleRouter);
  app.use('/api/performance', performanceRouter);
  app.use('/api/allocations', allocationsRouter);
  app.use('/api', usersRouter);
  app.use('/api', apiRouter);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IAE Lead Desk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
