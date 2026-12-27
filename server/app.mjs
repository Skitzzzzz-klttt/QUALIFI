import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { jobRoutes } from './routes/jobs.mjs';
import { authRoutes } from './auth/routes.mjs';
import { listSkills } from './controllers/profile.mjs';
import { localFiles } from './services/privateFiles.mjs';

async function databaseReady() {
  const { connection } = mongoose;
  if (connection.readyState !== 1) return false;
  await connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
  return true;
}

export function createApp({
  clientOrigin = 'http://localhost:5173',
  apiOrigin = 'http://127.0.0.1:3000',
  accounts,
  passwordReset,
  requireEmailVerification,
  cookieName,
  team,
  localAdmin,
  lessonDirectory,
  frontendDirectory,
  readOnly = false,
  documentDirectory,
  checkDatabase = databaseReady,
  getJobs
} = {}) {
  const app = express();
  app.locals.privateFiles = team?.files ?? localFiles(documentDirectory);
  app.disable('x-powered-by');
  app.use(helmet());
  if (team) {
    app.set('trust proxy', 1);
    app.use(team.authorize);
  }
  app.use(cors({ origin: [clientOrigin], credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  if (readOnly) app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    res.status(403).json({ error: 'Sample database is read-only. Use the development app.' });
  });
  if (lessonDirectory) app.use('/lesson', express.static(lessonDirectory));
  if (frontendDirectory) app.use(express.static(frontendDirectory));

  app.get('/api/health', (_req, res) => {
    res.json({ service: 'qualifi', status: 'ok' });
  });

  app.get('/api/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    let ready = false;
    try {
      ready = await checkDatabase();
    } catch {
      // A failed ping is a readiness failure. Keep connection details private.
    }
    res.status(ready ? 200 : 503).json({ database: ready ? 'ready' : 'unavailable' });
  });

  app.use('/api/jobs', jobRoutes(getJobs));
  app.get('/api/skills', listSkills);
  app.use('/api', authRoutes({
    accounts, passwordReset, requireEmailVerification, clientOrigin, apiOrigin, cookieName, team,
    localAdmin: team || readOnly ? undefined : localAdmin
  }));
  app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === 'PASSWORD_WORK_BUSY') {
      return res.set('Retry-After', '5').status(503).json({ error: 'Please try again shortly.' });
    }
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
