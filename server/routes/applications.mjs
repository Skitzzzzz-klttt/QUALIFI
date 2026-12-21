import { Router } from 'express';
import mongoose from 'mongoose';
import { recordApplication, listApplications, readApplication, editApplication } from '../controllers/applications.mjs';

// Mounted behind requireLogin, which sets req.profile using the session cookie.
export const applicationRoutes = Router();
applicationRoutes.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  next();
});
applicationRoutes.param('id', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ error: 'Invalid application ID' });
  if (Object.keys(req.query).length) return res.status(400).json({ error: 'Unexpected query parameters' });
  next();
});
applicationRoutes.post('/', recordApplication);
applicationRoutes.get('/', listApplications);
applicationRoutes.get('/:id', readApplication);
applicationRoutes.patch('/:id', editApplication);
