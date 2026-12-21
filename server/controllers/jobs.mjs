import Decimal from 'decimal.js';
import Job from '../models/Job.mjs';
import Skill from '../models/Skill.mjs';
import { pagination } from './pagination.mjs';

export const summary = 'title company industry location workMode applicationUrl salary publishedAt expiresAt';

// Preserve the original references and order when a listing is no longer public.
export async function withJobSummaries(rows) {
  if (!rows.length) return [];
  const jobs = await Job.find({ _id: { $in: rows.map(row => row.jobId) } }).live().select(summary).lean();
  const byId = new Map(jobs.map(job => [String(job._id), job]));
  return rows.map(row => ({ ...row, job: byId.get(String(row.jobId)) ?? null }));
}

const supported = new Set(['q', 'industry', 'location', 'workMode', 'salary',
  'minSalary', 'maxSalary', 'currency', 'period', 'page', 'limit']);

// Only accept known scalar parameters. Never pass req.query directly to MongoDB.
export function parseSearch(query) {
  const values = {};
  for (const [key, value] of Object.entries(query)) {
    if (!supported.has(key) || typeof value !== 'string' || value.length > 100) {
      return { error: 'Use supported filters once each, up to 100 characters.' };
    }
    if (value.trim()) values[key] = value.trim();
  }
  const { q, industry, location, workMode, salary, currency, period, minSalary, maxSalary } = values;
  const paging = pagination(values);
  if (paging.error) return paging;
  const filter = {};
  for (const [key, value] of Object.entries({ industry, location })) {
    if (value) filter[key] = new RegExp('^' + RegExp.escape(value) + '$', 'i');
  }
  if (workMode) {
    if (!['onsite', 'hybrid', 'remote'].includes(workMode)) return { error: 'Invalid work mode.' };
    filter.workMode = workMode;
  }
  if (salary) {
    if (!['disclosed', 'undisclosed'].includes(salary)) return { error: 'Invalid salary visibility.' };
    filter.salary = salary === 'disclosed' ? { $ne: null } : null;
  }
  if (minSalary || maxSalary || currency || period) {
    if (salary === 'undisclosed') return { error: 'Undisclosed jobs cannot be compared by pay.' };
    if (!currency || !/^[a-z]{3}$/i.test(currency) || !['hour', 'month', 'year'].includes(period)) {
      return { error: 'Choose a three-letter currency and hour, month or year.' };
    }
    for (const amount of [minSalary, maxSalary]) {
      if (amount && (!/^\d+(\.\d+)?$/.test(amount) || amount.replace('.', '').length > 34)) {
        return { error: 'Use non-negative salary amounts with at most 34 digits.' };
      }
    }
    if (minSalary && maxSalary && new Decimal(minSalary).gt(maxSalary)) {
      return { error: 'Minimum salary cannot exceed maximum salary.' };
    }
    filter['salary.currency'] = currency.toUpperCase();
    filter['salary.period'] = period;
    // Inclusive overlap. Mongoose casts strings directly to Decimal128, including "0".
    if (minSalary) filter['salary.maximum'] = { $gte: minSalary };
    if (maxSalary) filter['salary.minimum'] = { $lte: maxSalary };
  }
  return { filter, q, ...paging };
}

export async function listJobs({ filter, q, skip, limit }) {
  if (Job.db.readyState !== 1) return null;
  if (q) {
    const pattern = new RegExp(RegExp.escape(q), 'i');
    const ids = await Skill.find({ $or: [{ name: pattern }, { aliases: pattern }] }).distinct('_id');
    filter.$or = [{ title: pattern }, { company: pattern }, { description: pattern },
      { 'requirements.skillId': { $in: ids } }];
  }
  return Job.find(filter).live().select(summary)
    .sort({ publishedAt: -1, _id: -1 }).skip(skip).limit(limit).lean();
}

export async function findJob(id) {
  // Apply the same visibility rule even when someone follows a direct link.
  const job = await Job.findById(id).live()
    .select(summary + ' description requirements minimumExperienceMonths formalRequirements').lean();
  if (job) await nameRequirements([job]);
  return job;
}

export async function nameRequirements(jobs) {
  const ids = jobs.flatMap(job => job.requirements.map(r => r.skillId));
  if (!ids.length) return;
  const skills = await Skill.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(skills.map(skill => [String(skill._id), skill.name]));
  for (const job of jobs) {
    for (const entry of job.requirements) entry.name = names.get(String(entry.skillId)) ?? null;
  }
}
