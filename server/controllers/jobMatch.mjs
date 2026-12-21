import mongoose from 'mongoose';
import { findJob, nameRequirements, summary } from './jobs.mjs';
import Job from '../models/Job.mjs';
import { pagination } from './pagination.mjs';
import { matchSkills } from '../services/skillMatch.mjs';

// Compare a page of live listings in one batch rather than one request per card.
export async function opportunities(req, res) {
  const page = pagination(req.query);
  if (page.error || Object.keys(req.query).some(key => !['page', 'limit'].includes(key))) {
    return res.status(400).json({ error: 'Use a valid page and limit.' });
  }
  if (Job.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  const rows = await Job.find().live()
    .select(summary + ' description requirements minimumExperienceMonths formalRequirements')
    .sort({ publishedAt: -1, _id: -1 }).skip(page.skip).limit(page.limit + 1).lean();
  const hasMore = rows.length > page.limit;
  if (hasMore) rows.pop();
  await nameRequirements(rows);
  const jobs = rows.map(job => ({ ...job, match: matchSkills(req.profile, job) }));
  res.json({ jobs, hasMore });
}

export async function loadJobMatch(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id) || Object.keys(req.query).length) {
    return res.status(400).json({ error: 'Provide only a job ID in the URL.' });
  }
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const job = await findJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job unavailable' });
  res.locals.match = {
    jobId: job._id, title: job.title, company: job.company,
    ...matchSkills(req.profile, job)
  };
  next();
}
