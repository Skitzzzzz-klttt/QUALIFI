import { Router } from 'express';
import mongoose from 'mongoose';
import { planCourse, listProgress, readProgress, updateProgress } from '../controllers/learningProgress.mjs';

// requireLogin supplies the owner. The ID in the URL always identifies a course.
export const learningProgressRoutes = Router();
learningProgressRoutes.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  next();
});
learningProgressRoutes.param('courseId', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id) || Object.keys(req.query).length) {
    return res.status(400).json({ error: 'Provide only the course ID in the URL.' });
  }
  next();
});
learningProgressRoutes.post('/', planCourse);
learningProgressRoutes.get('/', listProgress);
learningProgressRoutes.get('/:courseId', readProgress);
learningProgressRoutes.patch('/:courseId', updateProgress);
