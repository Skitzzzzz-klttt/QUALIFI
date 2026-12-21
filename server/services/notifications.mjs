import Notification from '../models/Notification.mjs';
import Job from '../models/Job.mjs';
import Course from '../models/Course.mjs';
import { matchSkills } from './skillMatch.mjs';
import { indexGuard } from '../controllers/indexes.mjs';

const ensureIndexes = indexGuard(Notification);

// Only server-side events supply the recipient, target, message and deduplication key.
async function deliver(event) {
  await ensureIndexes();
  try {
    await Notification.create(event);
    return true;
  } catch (error) {
    // Another request may have delivered the same event after the lookup.
    if (error.code === 11000 && error.keyPattern?.eventKey) return false;
    throw error;
  }
}

export async function discoverJobs(profile) {
  const skillIds = profile.skills.map(skill => skill.skillId);
  if (!skillIds.length) return 0;
  const profileId = profile._id;
  const seen = await Notification.distinct('targetId', { profileId, type: 'newJob' });
  const jobs = Job.find({
    _id: { $nin: seen },
    requirements: { $elemMatch: { isMandatory: true, skillId: { $in: skillIds } } }
  }).live().select('title company requirements formalRequirements minimumExperienceMonths').lean().cursor();
  let created = 0;
  for await (const job of jobs) {
    const { met, total } = matchSkills(profile, job).coverage;
    if (!total || met !== total) continue;
    const sent = await deliver({
      profileId, type: 'newJob', targetId: job._id, eventKey: 'job:' + job._id,
      message: 'New skill match: ' + job.title + ' at ' + job.company + '. You met ' + met + ' of ' + total + ' required skills.'
    });
    if (sent) created++;
  }
  return created;
}

// The user's edit has already succeeded. Do not report it as failed if delivery fails.
export async function notifyChange(res, row, type) {
  try {
    if (type === 'applicationUpdate') {
      const job = await Job.findById(row.jobId).live().select('title').lean();
      const label = row.status === 'underReview' ? 'under review' : row.status;
      const subject = job ? 'your ' + job.title + ' application' : 'your application';
      await deliver({
        profileId: row.profileId, type, targetId: row._id,
        eventKey: 'application:' + row._id + ':' + row.status + ':' + row.updatedAt.getTime(),
        message: 'You marked ' + subject + ' as ' + label + '.'
      });
    } else if (type === 'milestone' && row.status === 'completed') {
      const course = await Course.findById(row.courseId).select('title').lean();
      if (!course) return;
      await deliver({
        profileId: row.profileId, type, targetId: row._id,
        eventKey: 'completion:' + row._id + ':' + row.completedAt.getTime(),
        message: 'You completed ' + course.title + '.'
      });
    }
  } catch {
    res.set('X-Notification-Delivery', 'failed');
    console.warn('Notification delivery failed after a saved ' + type + ' change.');
  }
}
