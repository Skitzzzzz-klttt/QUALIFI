import mongoose from 'mongoose';
import Application, { statuses } from '../models/Application.mjs';
import Job from '../models/Job.mjs';
import { withJobSummaries } from './jobs.mjs';
import { indexGuard } from './indexes.mjs';
import { pagination } from './pagination.mjs';
import { notifyChange } from '../services/notifications.mjs';

const ensureIndexes = indexGuard(Application);
const fields = '_id jobId status appliedAt source notes createdAt updatedAt';

function validBody(body, creating) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const allowed = creating ? ['jobId', 'appliedAt', 'status', 'notes'] : ['status', 'notes'];
  const keys = Object.keys(body);
  if (!keys.length || keys.some(key => !allowed.includes(key))) return false;
  if (body.status !== undefined && !statuses.includes(body.status)) return false;
  const { notes } = body;
  return notes === undefined || (!creating && notes === null)
    || (typeof notes === 'string' && notes.trim().length > 0 && notes.length <= 2000);
}

function submissionDate(value) {
  if (value === undefined) return new Date();
  // Date-only values represent midnight UTC. Timestamps must include their zone.
  if (typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value)) return null;
  const day = value.slice(0, 10);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now()) return null;
  // Date.parse can normalise impossible dates such as February 30.
  return new Date(day).toISOString().startsWith(day) ? date : null;
}

async function sendApplication(res, row, status = 200) {
  if (!row) return res.status(404).json({ error: 'Application not found' });
  const [application] = await withJobSummaries([row]);
  res.status(status).json({ application });
}

export async function recordApplication(req, res) {
  if (Object.keys(req.query).length || !validBody(req.body, true)
    || typeof req.body.jobId !== 'string' || !mongoose.isObjectIdOrHexString(req.body.jobId)) {
    return res.status(400).json({ error: 'Send a valid jobId and optional appliedAt, status and notes.' });
  }
  const { jobId, notes, status } = req.body;
  const appliedAt = submissionDate(req.body.appliedAt);
  if (!appliedAt) return res.status(400).json({ error: 'Use a valid submission date up to today.' });
  if (!await Job.exists({ _id: jobId }).live()) return res.status(404).json({ error: 'Job unavailable' });
  await ensureIndexes();
  try {
    const row = await Application.recordForProfile(req.profile._id, { jobId, appliedAt, status, notes });
    const { _id, source, createdAt, updatedAt } = row;
    return sendApplication(res, { _id, jobId: row.jobId, status: row.status, appliedAt,
      notes: row.notes, source, createdAt, updatedAt }, 201);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Application already recorded' });
    throw error;
  }
}

export async function listApplications(req, res) {
  const query = req.query;
  if (Object.keys(query).some(key => !['status', 'page', 'limit'].includes(key))
    || (query.status !== undefined && !statuses.includes(query.status))) {
    return res.status(400).json({ error: 'Use a valid status, page and limit.' });
  }
  const paging = pagination(query);
  if (paging.error) return res.status(400).json(paging);
  const find = Application.forProfile(req.profile._id);
  if (query.status) find.where('status').equals(query.status);
  const rows = await find.select(fields).skip(paging.skip).limit(paging.limit + 1).lean();
  const hasMore = rows.length > paging.limit;
  if (hasMore) rows.pop();
  res.json({ applications: await withJobSummaries(rows), hasMore });
}

export async function readApplication(req, res) {
  const row = await Application.findOne({ _id: req.params.id, profileId: req.profile._id }).select(fields).lean();
  return sendApplication(res, row);
}

export async function editApplication(req, res) {
  if (!validBody(req.body, false)) {
    return res.status(400).json({ error: 'Send a valid status or notes of 1–2000 characters. Use null to clear notes.' });
  }
  const profileId = req.profile._id;
  const update = Application.updateForProfile(profileId, req.params.id, req.body);
  let previous;
  if (req.body.status !== undefined) {
    previous = await Application.findOne({ profileId, _id: req.params.id }).select('status').lean();
    if (!previous) return sendApplication(res, null);
    // Confirm the status we compared is still current before announcing a transition.
    update.where('status').equals(previous.status);
  }
  const row = await update.select(fields).lean();
  if (previous && !row) return res.status(409).json({ error: 'Application changed. Refresh and try again.' });
  if (previous && previous.status !== row.status) {
    await notifyChange(res, { ...row, profileId }, 'applicationUpdate');
  }
  return sendApplication(res, row);
}
