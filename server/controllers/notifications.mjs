import Notification from '../models/Notification.mjs';
import Application from '../models/Application.mjs';
import LearningProgress from '../models/LearningProgress.mjs';
import Job from '../models/Job.mjs';
import { pagination } from './pagination.mjs';
import { discoverJobs } from '../services/notifications.mjs';

const fields = '_id type targetId message readAt createdAt updatedAt';
const types = Notification.schema.path('type').enumValues;
const missing = res => res.status(404).json({ error: 'Notification not found' });
const owned = req => ({ _id: req.params.id, profileId: req.profile._id });
const count = profileId => Notification.countDocuments({ profileId, readAt: null });

export async function listNotifications(req, res) {
  const { type, unread } = req.query;
  const paging = pagination(req.query);
  if (paging.error || Object.keys(req.query).some(key => !['type', 'unread', 'page', 'limit'].includes(key))
    || (type !== undefined && !types.includes(type))
    || (unread !== undefined && !['true', 'false'].includes(unread))) {
    return res.status(400).json({ error: 'Use a valid type, unread, page and limit.' });
  }
  const profileId = req.profile._id;
  const find = unread === 'true' ? Notification.unreadForProfile(profileId) : Notification.forProfile(profileId);
  if (unread === 'false') find.where('readAt').ne(null);
  if (type) find.where('type').equals(type);
  const [notifications, unreadCount] = await Promise.all([
    find.select(fields).skip(paging.skip).limit(paging.limit + 1).lean(),
    count(profileId)
  ]);
  const hasMore = notifications.length > paging.limit;
  if (hasMore) notifications.pop();
  res.json({ notifications, hasMore, unreadCount });
}

// Recheck the current target. Historical messages remain readable after a job closes.
export async function readNotification(req, res) {
  const notification = await Notification.findOne(owned(req)).select(fields).lean();
  if (!notification) return missing(res);
  const { targetId, type } = notification;
  const filter = { _id: targetId, profileId: req.profile._id };
  let target;
  if (type === 'newJob') {
    target = await Job.findById(targetId).live().select('title company location workMode').lean();
  } else if (type === 'applicationUpdate') {
    target = await Application.findOne(filter).select('jobId status appliedAt').lean();
  } else {
    target = await LearningProgress.findOne(filter).select('courseId status completedAt').lean();
  }
  res.json({ notification, target });
}

export async function markRead(req, res) {
  const profileId = req.profile._id;
  const notification = await Notification.markReadForProfile(profileId, req.params.id).select(fields).lean()
    ?? await Notification.findOne(owned(req)).select(fields).lean();
  if (!notification) return missing(res);
  res.json({ notification, unreadCount: await count(profileId) });
}

export async function markAllRead(req, res) {
  const profileId = req.profile._id;
  const result = await Notification.updateMany({ profileId, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ marked: result.modifiedCount, unreadCount: await count(profileId) });
}

export async function syncMatches(req, res) {
  const created = await discoverJobs(req.profile);
  res.json({ created, unreadCount: await count(req.profile._id) });
}
