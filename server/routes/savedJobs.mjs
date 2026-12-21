import { Router } from 'express';
import { listSavedJobs, saveJob, removeSavedJob } from '../controllers/savedJobs.mjs';
import SavedJob from '../models/SavedJob.mjs';
import { recommendForSavedJobs } from '../controllers/recommendations.mjs';

// requireLogin has already resolved req.profile from the session.
export function savedJobRoutes() {
  const router = Router();
  router.use((req, res, next) => {
    if (SavedJob.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
    next();
  });
  router.get('/', listSavedJobs);
  router.get('/recommendations', recommendForSavedJobs);
  router.post('/', saveJob);
  router.delete('/:jobId', removeSavedJob);
  return router;
}
