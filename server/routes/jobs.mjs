import { Router } from 'express';
import mongoose from 'mongoose';
import { parseSearch, listJobs, findJob } from '../controllers/jobs.mjs';

export function jobRoutes(getJobs = listJobs) {
  const router = Router();
  router.get('/', async (req, res) => {
    const search = parseSearch(req.query);
    if (search.error) return res.status(400).json(search);
    const jobs = await getJobs(search);
    if (jobs === null) return res.status(503).json({ error: 'Database unavailable' });
    res.json({ jobs });
  });
  router.get('/:id', async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database unavailable' });
    }
    const job = await findJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job unavailable' });
    res.json({ job });
  });
  return router;
}
