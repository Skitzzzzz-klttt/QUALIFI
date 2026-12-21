import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Course from '../models/Course.mjs';
import LearningProgress from '../models/LearningProgress.mjs';
import Profile from '../models/Profile.mjs';
import Job from '../models/Job.mjs';

test('recommendations use current gaps, bookmarks and private progress', async t => {
  const { request, register } = await startTracker(t, '/jobs/', { withCourses: true });
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { jobs } = (await request('GET', '/jobs')).data;
  const { skills } = (await request('GET', '/skills')).data;
  const skill = name => skills.find(s => s.name === name)._id;
  const job = title => jobs.find(j => j.title === title)._id;
  const junior = job('Junior Frontend Developer');
  const ui = job('UI Engineer');
  const path = '/jobs/' + junior + '/recommendations';
  const all = '/saved-jobs/recommendations';
  const get = async (url = path, user = maya) => (await request('GET', url, user.cookie)).data;
  const jsPath = '/profile/skills/' + skill('JavaScript');
  for (const [name, level] of [['HTML', 2], ['CSS', 2], ['JavaScript', 1]]) {
    await request('POST', '/profile/skills', maya.cookie, { skillId: skill(name), level }, 201);
  }

  await t.test('both private routes require a session and reject identity overrides', async () => {
    for (const url of [path, all]) {
      await request('GET', url, null, undefined, 401);
      await request('GET', url + '?profileId=' + sam.id, maya.cookie, undefined, 400);
    }
    await request('GET', '/jobs/bad/recommendations', maya.cookie, undefined, 400);
    await request('GET', '/jobs/ffffffffffffffffffffffff/recommendations', maya.cookie, undefined, 404);
  });
  await t.test('JavaScript precedes preferred React, with no suggestions for HTML or CSS', async () => {
    const result = await get();
    assert.equal(result.matches[0].coverage.percent, 67);
    assert.deepEqual(result.recommendations.map(c => c.title), ['JavaScript Forms Lab', 'React Components']);
    assert.equal(result.recommendations[0].reasons[0].levelGap, 1);
    assert.match(result.recommendations[0].reasons[0].explanation, /event listeners/);
    assert.equal(result.recommendations[1].reasons[0].priority, 'preferred');
  });
  await t.test('an unconfirmed level prompts confirmation and correcting proficiency removes the course', async () => {
    await request('PATCH', jsPath, maya.cookie, { level: null });
    const unknown = await get();
    assert.equal(unknown.unconfirmed[0].name, 'JavaScript');
    assert.equal(unknown.recommendations.length, 1);
    await request('PATCH', jsPath, maya.cookie, { level: 2 });
    const met = await get();
    assert.equal(met.matches[0].coverage.percent, 100);
    assert.equal(met.unconfirmed.length, 0);
    assert.deepEqual(met.recommendations.map(c => c.title), ['React Components']);
    await request('PATCH', jsPath, maya.cookie, { level: 1 });
  });
  await t.test('saved jobs are personal, live and ranked by distinct roles', async () => {
    for (const jobId of [junior, ui]) await request('POST', '/saved-jobs', maya.cookie, { jobId }, 201);
    const result = await get(all);
    assert.equal(result.matches.length, 2);
    assert.equal(result.recommendations[0].title, 'JavaScript Forms Lab');
    assert.equal(result.recommendations[0].requiredJobs, 2);
    assert.equal(result.recommendations.filter(c => c.title === 'React Components').length, 1);
    assert.deepEqual((await get(all, sam)).recommendations, []);
    await Job.updateOne({ _id: ui }, { status: 'closed' });
    assert.equal((await get(all)).matches.length, 1);
    await request('GET', '/jobs/' + ui + '/recommendations', maya.cookie, undefined, 404);
  });
  await t.test('completion is separate from proficiency, scoped by owner and never edits profiles', async () => {
    const courseId = (await get()).recommendations[0].courseId;
    const before = await Profile.findById(maya.id).lean();
    await LearningProgress.planForProfile(maya.id, courseId);
    assert.equal((await get()).recommendations[0].status, 'planned');
    await LearningProgress.updateStatusForProfile(maya.id, courseId, 'inProgress');
    assert.equal((await get()).recommendations[0].status, 'inProgress');
    await LearningProgress.updateStatusForProfile(maya.id, courseId, 'completed');
    const result = await get();
    assert.equal(result.matches[0].coverage.percent, 67);
    assert.equal(result.completed[0].courseId, courseId);
    assert.equal(result.recommendations.length, 1);
    assert.equal((await get(path, sam)).completed.length, 0);
    assert.deepEqual(await Profile.findById(maya.id).lean(), before);
    await Course.updateMany({}, { isActive: false });
    const inactive = await get();
    assert.deepEqual(inactive.recommendations, []);
    assert.deepEqual(inactive.completed, []);
    assert.equal(inactive.uncovered.length, 2);
  });
});
