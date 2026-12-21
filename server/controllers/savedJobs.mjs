import mongoose from 'mongoose';
import SavedJob from '../models/SavedJob.mjs';
import Job from '../models/Job.mjs';
import { withJobSummaries } from './jobs.mjs';
import { indexGuard } from './indexes.mjs';
import { pagination } from './pagination.mjs';

const validId = value => typeof value === 'string' && mongoose.isObjectIdOrHexString(value);
const hasQuery = req => Object.keys(req.query).length > 0;

const ensureIndexes = indexGuard(SavedJob);

export async function saveJob(req, res) {
  const { jobId } = req.body ?? {};
  if (!validId(jobId) || Object.keys(req.body).length !== 1 || hasQuery(req)) {
    return res.status(400).json({ error: 'Send only a valid jobId.' });
  }
  if (!await Job.exists({ _id: jobId }).live()) {
    return res.status(404).json({ error: 'Job unavailable' });
  }
  await ensureIndexes();
  try {
    const saved = await SavedJob.create({ profileId: req.profile._id, jobId });
    res.status(201).json({ savedJob: { jobId: saved.jobId, createdAt: saved.createdAt } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Job already saved' });
    throw error;
  }
}

export async function listSavedJobs(req, res) {
  const query = req.query;
  if (Object.keys(query).some(key => !['page', 'limit'].includes(key))) {
    return res.status(400).json({ error: 'Only page and limit are supported.' });
  }
  const paging = pagination(query);
  if (paging.error) return res.status(400).json(paging);
  const { skip, limit } = paging;
  const rows = await SavedJob.forProfile(req.profile._id)
    .select('jobId createdAt -_id').skip(skip).limit(limit + 1).lean();
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();

  res.json({ savedJobs: await withJobSummaries(rows), hasMore });
}

export async function removeSavedJob(req, res) {
  const { jobId } = req.params;
  if (!validId(jobId) || hasQuery(req) || req.body !== undefined) {
    return res.status(400).json({ error: 'Provide only the job ID in the URL.' });
  }
  const result = await SavedJob.removeForProfile(req.profile._id, jobId);
  if (!result.deletedCount) return res.status(404).json({ error: 'Saved job not found' });
  res.status(204).end();
}
