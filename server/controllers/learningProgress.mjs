import mongoose from 'mongoose';
import LearningProgress from '../models/LearningProgress.mjs';
import Course from '../models/Course.mjs';
import { pagination } from './pagination.mjs';
import { indexGuard } from './indexes.mjs';
import { notifyChange } from '../services/notifications.mjs';

const ensureIndexes = indexGuard(LearningProgress);
const statuses = LearningProgress.schema.path('status').enumValues;
const fields = '_id courseId status startedAt completedAt createdAt updatedAt';
const missing = res => res.status(404).json({ error: 'Learning record not found' });

function only(body, key) {
  return body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).length === 1 && Object.hasOwn(body, key);
}

// History includes retired courses, even when a job stops recommending them.
async function withCourses(rows) {
  if (!rows.length) return [];
  const courses = await Course.find({ _id: { $in: rows.map(row => row.courseId) } })
    .select('title provider resourceType isActive url lastCheckedAt coverage').lean();
  const byId = new Map();
  for (const course of courses) {
    if (!course.isActive) {
      delete course.url;
      delete course.coverage;
    }
    byId.set(String(course._id), course);
  }
  return rows.map(({ _id, courseId, status, startedAt, completedAt, createdAt, updatedAt }) => ({
    _id, courseId, status, startedAt, completedAt, createdAt, updatedAt,
    course: byId.get(String(courseId)) ?? null
  }));
}

async function sendRecord(res, row, code = 200) {
  if (!row) return missing(res);
  const [progress] = await withCourses([row]);
  res.status(code).json({ progress });
}

export async function planCourse(req, res) {
  if (!only(req.body, 'courseId') || typeof req.body.courseId !== 'string'
    || !mongoose.isObjectIdOrHexString(req.body.courseId) || Object.keys(req.query).length) {
    return res.status(400).json({ error: 'Send only a valid courseId.' });
  }
  const { courseId } = req.body;
  if (!await Course.exists({ _id: courseId, isActive: true })) {
    return res.status(404).json({ error: 'Course unavailable' });
  }
  await ensureIndexes();
  try {
    const row = await LearningProgress.planForProfile(req.profile._id, courseId);
    return sendRecord(res, row, 201);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Course already tracked' });
    throw error;
  }
}

export async function listProgress(req, res) {
  const query = req.query;
  if (Object.keys(query).some(key => !['status', 'page', 'limit'].includes(key))
    || (query.status !== undefined && !statuses.includes(query.status))) {
    return res.status(400).json({ error: 'Use a valid status, page and limit.' });
  }
  const paging = pagination(query);
  if (paging.error) return res.status(400).json(paging);
  const find = LearningProgress.forProfile(req.profile._id);
  if (query.status) find.where('status').equals(query.status);
  const rows = await find.select(fields).skip(paging.skip).limit(paging.limit + 1).lean();
  const hasMore = rows.length > paging.limit;
  if (hasMore) rows.pop();
  res.json({ progress: await withCourses(rows), hasMore });
}

export async function readProgress(req, res) {
  const row = await LearningProgress.findOne({
    profileId: req.profile._id, courseId: req.params.courseId
  }).select(fields).lean();
  return sendRecord(res, row);
}

export async function updateProgress(req, res) {
  if (!only(req.body, 'status') || !statuses.includes(req.body.status)) {
    return res.status(400).json({ error: 'Send only a status of planned, inProgress or completed.' });
  }
  const { courseId } = req.params;
  if (!await Course.exists({ _id: courseId, isActive: true })) return missing(res);
  try {
    const row = await LearningProgress.updateStatusForProfile(req.profile._id, courseId, req.body.status);
    if (row?.status === 'completed') await notifyChange(res, row, 'milestone');
    return sendRecord(res, row);
  } catch (error) {
    if (error instanceof mongoose.Error.DocumentNotFoundError) {
      return res.status(409).json({ error: 'Progress changed in another request. Refresh and try again.' });
    }
    throw error;
  }
}
