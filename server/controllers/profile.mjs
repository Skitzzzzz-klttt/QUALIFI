import mongoose from 'mongoose';
import Profile from '../models/Profile.mjs';
import Skill from '../models/Skill.mjs';

function onlyFields(body, allowed) {
  return body && typeof body === 'object' && !Array.isArray(body)
    && Object.keys(body).length > 0 && Object.keys(body).every(key => allowed.includes(key));
}

const text = value => typeof value === 'string' && value.trim().length > 0;
const validLevel = value => value === null || [1, 2, 3].includes(value);
const validId = value => typeof value === 'string' && mongoose.isObjectIdOrHexString(value);

function validQualification(item) {
  if (!onlyFields(item, ['kind', 'title', 'issuer', 'awardedAt', 'expiresAt'])) return false;
  if (!['degree', 'certification'].includes(item.kind) || !text(item.title)) return false;
  if (item.issuer !== undefined && !text(item.issuer)) return false;
  return [item.awardedAt, item.expiresAt].every(date => date === undefined ||
    (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(date)
      && Number.isFinite(Date.parse(date))
      && new Date(date.slice(0, 10)).toISOString().startsWith(date.slice(0, 10))));
}

function validProfilePatch(body) {
  const optional = ['careerGoal', 'location', 'portfolioUrl'];
  if (!onlyFields(body, [...optional, 'displayName', 'experienceMonths', 'qualifications'])) return false;
  return Object.entries(body).every(([key, value]) => {
    if (key === 'displayName') return text(value) && value.trim().length <= 100;
    if (key === 'experienceMonths') return value === null || (Number.isInteger(value) && value >= 0);
    if (key === 'qualifications') return Array.isArray(value) && value.every(validQualification);
    return value === null || text(value);
  });
}

export async function listSkills(req, res) {
  const { q = '' } = req.query;
  if (typeof q !== 'string' || q.length > 100) return res.status(400).json({ error: 'Invalid search term' });
  if (Skill.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  // Escape punctuation so names such as C++ are literal search terms.
  const term = RegExp.escape(q.trim());
  const match = new RegExp(term, 'i');
  const filter = term ? { $or: [{ name: match }, { aliases: match }] } : {};
  const skills = await Skill.find(filter).select('name aliases').sort({ name: 1 }).lean();
  res.json({ skills });
}

export function readProfile(req, res) {
  res.json({ profile: req.profile });
}

// Only the session determines whose data changes. Login and skill fields are off limits here.
export async function editProfile(req, res) {
  if (!validProfilePatch(req.body)) return res.status(400).json({ error: 'Invalid profile fields' });
  if (Profile.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  for (const [key, value] of Object.entries(req.body)) {
    req.profile.set(key, value === null && key !== 'experienceMonths' ? undefined : value);
  }
  try {
    await req.profile.save();
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) {
      return res.status(400).json({ error: 'Invalid profile data', fields: Object.keys(error.errors) });
    }
    throw error;
  }
  readProfile(req, res);
}

const updateOptions = { returnDocument: 'after', runValidators: true };

export async function addSkill(req, res) {
  const { skillId, level = null } = req.body ?? {};
  if (!onlyFields(req.body, ['skillId', 'level']) || !validId(skillId) || !validLevel(level)) {
    return res.status(400).json({ error: 'Send a skillId and an optional level of 1, 2, 3 or null' });
  }
  if (Profile.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  if (!await Skill.exists({ _id: skillId })) return res.status(404).json({ error: 'Unknown skill' });
  // Check and append in one write, so concurrent requests cannot add the same ID twice.
  const profile = await Profile.findOneAndUpdate(
    { _id: req.profile._id, 'skills.skillId': { $ne: skillId } },
    { $push: { skills: { skillId, level } } }, updateOptions
  );
  if (!profile) return res.status(409).json({ error: 'Skill already added' });
  res.status(201).json({ profile });
}

async function changeSkill(req, res, update) {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid skill ID' });
  if (Profile.db.readyState !== 1) return res.status(503).json({ error: 'Database unavailable' });
  const profile = await Profile.findOneAndUpdate(
    { _id: req.profile._id, 'skills.skillId': req.params.id }, update, updateOptions
  );
  if (!profile) return res.status(404).json({ error: 'Skill is absent from your profile' });
  res.json({ profile });
}

export function editSkill(req, res) {
  if (!onlyFields(req.body, ['level']) || !validLevel(req.body.level)) {
    return res.status(400).json({ error: 'Level must be 1, 2, 3 or null' });
  }
  return changeSkill(req, res, { $set: { 'skills.$.level': req.body.level } });
}

export function removeSkill(req, res) {
  return changeSkill(req, res, { $pull: { skills: { skillId: req.params.id } } });
}
