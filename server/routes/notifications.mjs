import { Router } from 'express';
import mongoose from 'mongoose';
import { listNotifications, readNotification, markRead, markAllRead, syncMatches } from '../controllers/notifications.mjs';

export const notificationRoutes = Router();
notificationRoutes.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  if (req.method === 'PATCH' || req.method === 'POST') {
    if (Object.keys(req.query).length || !req.body || typeof req.body !== 'object'
      || Array.isArray(req.body) || Object.keys(req.body).length) {
      return res.status(400).json({ error: 'Send an empty JSON object.' });
    }
  }
  next();
});
notificationRoutes.param('id', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id) || Object.keys(req.query).length) {
    return res.status(400).json({ error: 'Provide only a notification ID.' });
  }
  next();
});
notificationRoutes.get('/', listNotifications);
notificationRoutes.get('/:id', readNotification);
notificationRoutes.post('/sync', syncMatches);
notificationRoutes.patch('/read-all', markAllRead);
notificationRoutes.patch('/:id/read', markRead);
