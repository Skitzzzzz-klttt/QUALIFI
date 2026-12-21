import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Profile from '../models/Profile.mjs';
import Course from '../models/Course.mjs';
import LearningProgress from '../models/LearningProgress.mjs';

test('learning progress over HTTP with temporary MongoDB', async t => {
  const path = '/learning-progress';
  const { request, register } = await startTracker(t, path, { withCourses: true });
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { skills } = (await request('GET', '/skills')).data;
  for (const [name, level] of [['HTML', 2], ['CSS', 2], ['JavaScript', 1]]) {
    await request('POST', '/profile/skills', maya.cookie,
      { skillId: skills.find(s => s.name === name)._id, level }, 201);
  }
  const { jobs } = (await request('GET', '/jobs')).data;
  const junior = jobs.find(job => job.title === 'Junior Frontend Developer')._id;
  const suggestions = async () => (await request('GET', '/jobs/' + junior + '/recommendations', maya.cookie)).data;
  const [js, react] = (await suggestions()).recommendations;
  const courseId = js.courseId;
  const other = react.courseId;
  const url = path + '/' + courseId;
  const before = await Profile.findById(maya.id).lean();
  const list = async (who, params = '') => (await request('GET', path + params, who.cookie)).data;
  const plan = (who, id, code = 201) => request('POST', path, who.cookie, { courseId: id }, code);
  const read = async who => (await request('GET', url, who.cookie)).data.progress;
  const change = async (who, status) => (await request('PATCH', url, who.cookie, { status })).data.progress;

  await t.test('reject malformed IDs, forged owners, timestamps and unknown filters', async () => {
    for (const body of [{}, { courseId: 'bad' }, { courseId: { $gt: '' } }, { courseId: [courseId] },
      { courseId, profileId: sam.id }, { courseId, status: 'completed' }, { courseId, startedAt: '2026-01-01' }]) {
      await request('POST', path, maya.cookie, body, 400);
    }
    for (const body of [{}, { status: 'paused' }, { status: ['planned'] }, { status: 'planned', courseId },
      { status: 'completed', completedAt: '2026-01-01' }, { status: 'completed', profileId: sam.id }]) {
      await request('PATCH', url, maya.cookie, body, 400);
    }
    for (const query of ['/bad', '?status=invalid', '?status=inProgress&status=planned', '?page=0',
      '?limit=51', '?profileId=' + sam.id, '/' + courseId + '?profileId=' + sam.id]) {
      await request('GET', path + query, maya.cookie, undefined, 400);
    }
    await plan(maya, 'ffffffffffffffffffffffff', 404);
    assert.deepEqual(await list(maya), { progress: [], hasMore: false });
  });

  await t.test('two simultaneous plan requests produce one private record', async () => {
    const replies = await Promise.all([plan(maya, courseId, null), plan(maya, courseId, null)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [201, 409]);
    assert.equal(await LearningProgress.countDocuments(), 1);
    const item = replies.find(r => r.status === 201).data.progress;
    assert.equal(item.status, 'planned');
    assert.equal(item.course.title, 'JavaScript Forms Lab');
    assert.equal(item.startedAt, undefined);
    assert.equal(item.completedAt, undefined);
    assert.deepEqual(await read(maya), item);
    assert.equal((await suggestions()).recommendations[0].status, 'planned');
  });

  await t.test('one applicant cannot read or change another’s progress', async () => {
    assert.equal((await list(sam)).progress.length, 0);
    await request('GET', url, sam.cookie, undefined, 404);
    await request('PATCH', url, sam.cookie, { status: 'completed' }, 404);
    await plan(sam, courseId);
    await change(sam, 'completed');
    assert.equal((await read(maya)).status, 'planned');
  });

  await t.test('server dates survive repeated updates and completion leaves skills unchanged', async () => {
    const start = await change(maya, 'inProgress');
    assert.ok(Number.isFinite(Date.parse(start.startedAt)));
    assert.equal(start.completedAt, undefined);
    assert.deepEqual(await change(maya, 'inProgress'), start);
    assert.equal((await suggestions()).recommendations[0].status, 'inProgress');
    const done = await change(maya, 'completed');
    assert.equal(done.startedAt, start.startedAt);
    assert.ok(Date.parse(done.completedAt) >= Date.parse(start.startedAt));
    assert.deepEqual(await change(maya, 'completed'), done);
    const data = await suggestions();
    assert.equal(data.completed[0].courseId, courseId);
    assert.equal(data.matches[0].coverage.percent, 67);
    assert.deepEqual(await Profile.findById(maya.id).lean(), before);
  });

  await t.test('filtered and paged history persists across logout, login and recommendation changes', async () => {
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await request('GET', url, maya.cookie, undefined, 401);
    maya.cookie = (await request('POST', '/auth/login', null, maya.credentials)).cookie;
    assert.equal((await read(maya)).status, 'completed');
    await plan(maya, other);
    const first = await list(maya, '?limit=1');
    assert.equal(first.hasMore, true);
    assert.equal(first.progress[0].courseId, other);
    const second = await list(maya, '?limit=1&page=2');
    assert.equal(second.hasMore, false);
    assert.deepEqual(second, await list(maya, '?status=completed'));
    const jsId = skills.find(s => s.name === 'JavaScript')._id;
    await request('PATCH', '/profile/skills/' + jsId, maya.cookie, { level: 2 });
    assert.equal((await suggestions()).completed.length, 0);
    assert.equal((await read(maya)).status, 'completed');
  });

  await t.test('reopening a course keeps its original start, resetting to planned clears dates', async () => {
    const done = await read(maya);
    const resumed = await change(maya, 'inProgress');
    assert.equal(resumed.startedAt, done.startedAt);
    assert.equal(resumed.completedAt, undefined);
    const reset = await change(maya, 'planned');
    assert.equal(reset.startedAt, undefined);
    assert.equal(reset.completedAt, undefined);
  });

  await t.test('inactive courses remain visible in history without a provider link', async () => {
    await Course.updateOne({ _id: other }, { isActive: false });
    await plan(sam, other, 404);
    await request('PATCH', path + '/' + other, maya.cookie, { status: 'inProgress' }, 404);
    const row = (await list(maya)).progress.find(r => r.courseId === other);
    assert.equal(row.course.title, react.title);
    assert.equal(row.course.isActive, false);
    assert.equal(row.course.url, undefined);
  });
});
