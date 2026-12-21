import Course from '../models/Course.mjs';
import LearningProgress from '../models/LearningProgress.mjs';
import SavedJob from '../models/SavedJob.mjs';
import Job from '../models/Job.mjs';
import { nameRequirements } from './jobs.mjs';
import { matchSkills } from '../services/skillMatch.mjs';
import { learningNeeds, rankCourses } from '../services/courseRecommendations.mjs';

async function recommend(profileId, matches) {
  const { gaps, unconfirmed } = learningNeeds(matches);
  const skillIds = [...new Set(gaps.map(gap => gap.skillId))];
  const courses = skillIds.length ? await Course.forSkills(skillIds)
    .select('title provider resourceType url lastCheckedAt coverage isActive').lean() : [];
  const history = courses.length ? await LearningProgress.forProfile(profileId)
    .where('courseId').in(courses.map(course => course._id)).select('courseId status -_id').lean() : [];
  return { matches, unconfirmed, ...rankCourses(gaps, courses, history) };
}

export async function recommendForJob(req, res) {
  res.json(await recommend(req.profile._id, [res.locals.match]));
}

export async function recommendForSavedJobs(req, res) {
  if (Object.keys(req.query).length) return res.status(400).json({ error: 'Unexpected query parameters' });
  const ids = await SavedJob.distinct('jobId', { profileId: req.profile._id });
  const jobs = await Job.find({ _id: { $in: ids } }).live().sort({ _id: 1 })
    .select('title company requirements minimumExperienceMonths formalRequirements').lean();
  await nameRequirements(jobs);
  const matches = jobs.map(job => ({
    jobId: job._id, title: job.title, company: job.company, ...matchSkills(req.profile, job)
  }));
  res.json(await recommend(req.profile._id, matches));
}
