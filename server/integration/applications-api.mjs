import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Job from '../models/Job.mjs';
import Application from '../models/Application.mjs';

test('manual application tracking over HTTP with isolated MongoDB', async t => {
  const path = '/applications';
  const { register, request } = await startTracker(t, path);
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { jobs } = (await request('GET', '/jobs')).data;
  const [jobId, other, draft, future, expired] = jobs.map(job => job._id);
  const post = (who, body, code = 201) => request('POST', path, who.cookie, body, code);
  const list = async (who, params = '') => (await request('GET', path + params, who.cookie)).data;
  const get = async (who, id, code = 200) =>
    (await request('GET', path + '/' + id, who.cookie, undefined, code)).data;
  const edit = async (who, id, body, code = 200) =>
    (await request('PATCH', path + '/' + id, who.cookie, body, code)).data;
  let id;

  await t.test('viewing or saving a listing never logs an application', async () => {
    await request('GET', '/jobs/' + jobId, maya.cookie);
    await request('POST', '/saved-jobs', maya.cookie, { jobId }, 201);
    assert.deepEqual(await list(maya), { applications: [], hasMore: false });
  });
  await t.test('invalid dates, unsafe IDs, owner and source overrides are rejected', async () => {
    for (const bad of [{ jobId: 'bad' }, { jobId: { $ne: null } }, { jobId: [jobId] },
      { source: 'employer' }, { profileId: sam.id }, { status: 'pending' }, { status: ['applied'] },
      { notes: '   ' }, { notes: 'x'.repeat(2001) }, { notes: {} }, { createdAt: '2026-12-03' },
      ...[null, 0, {}, '2026-02-30', '2026-01-01T13:00', '3000-01-01'].map(appliedAt => ({ appliedAt }))
    ]) await post(maya, { jobId, ...bad }, 400);
    for (const params of ['?profileId=' + sam.id, '?status=invalid', '?status=applied&status=offered',
      '?status[$ne]=abc', '?page=0', '?limit=51']) {
      await request('GET', path + params, maya.cookie, undefined, 400);
    }
    await get(maya, 'bad', 400);
    assert.equal(await Application.countDocuments(), 0);
  });
  await t.test('simultaneous submissions create one manual application with trimmed private notes', async () => {
    const body = { jobId, appliedAt: '2026-12-04T10:00:00+04:00', notes: '  Sent portfolio  ' };
    const replies = await Promise.all([post(maya, body, null), post(maya, body, null)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [201, 409]);
    const row = replies.find(r => r.status === 201).data.application;
    id = row._id;
    assert.equal(row.appliedAt, '2026-12-04T06:00:00.000Z');
    assert.equal(row.notes, 'Sent portfolio');
    assert.equal(row.status, 'applied');
    assert.equal(row.source, 'manual');
    assert.deepEqual(row.job, jobs[0]);
    assert.deepEqual((await get(maya, id)).application, row);
    assert.equal(await Application.countDocuments(), 1);
  });
  await t.test('another applicant cannot read or edit this record and can track the same job', async () => {
    assert.deepEqual((await list(sam)).applications, []);
    const missing = await get(sam, 'ffffffffffffffffffffffff', 404);
    assert.deepEqual(await get(sam, id, 404), missing);
    assert.deepEqual(await edit(sam, id, { status: 'rejected' }, 404), missing);
    const before = Date.now();
    const row = (await post(sam, { jobId })).data.application;
    assert.ok(Date.parse(row.appliedAt) >= before);
    assert.equal(row.notes, undefined);
    assert.notEqual(row._id, id);
    assert.equal((await get(maya, id)).application.status, 'applied');
  });
  await t.test('all seven statuses and private note edits preserve job and submission date', async () => {
    for (const body of [{}, { source: 'employer' }, { jobId: other }, { profileId: sam.id },
      { appliedAt: '2026-12-03' }, { notes: ' ' }, { status: { $ne: null } }, { status: 'pending' }]) {
      await edit(maya, id, body, 400);
    }
    for (const status of ['underReview', 'interview', 'offered', 'accepted', 'rejected', 'withdrawn', 'applied']) {
      const { application } = await edit(maya, id, { status });
      assert.equal(application.status, status);
      assert.equal(application.notes, 'Sent portfolio');
      assert.equal(application.jobId, jobId);
      assert.equal(application.appliedAt, '2026-12-04T06:00:00.000Z');
    }
    await edit(maya, id, { status: 'interview', notes: 'Call tomorrow' });
    const cleared = (await edit(maya, id, { notes: null })).application;
    assert.equal(cleared.notes, undefined);
    assert.equal(cleared.status, 'interview');
    assert.equal((await list(sam)).applications[0].status, 'applied');
  });
  await t.test('filter and paginate by submission date after logout and login', async () => {
    await post(maya, { jobId: other, appliedAt: '2026-12-05', status: 'offered' });
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await get(maya, id, 401);
    maya.cookie = (await request('POST', '/auth/login', null, maya.credentials)).cookie;
    const first = await list(maya, '?limit=1');
    assert.equal(first.hasMore, true);
    assert.equal(first.applications[0].jobId, other);
    const second = await list(maya, '?limit=1&page=2');
    assert.equal(second.hasMore, false);
    assert.equal(second.applications[0]._id, id);
    assert.deepEqual(await list(maya, '?status=interview'), second);
  });
  await t.test('closed jobs keep existing tracker entries editable but cannot receive new records', async () => {
    await Job.updateOne({ _id: jobId }, { status: 'closed' });
    await Job.updateOne({ _id: draft }, { status: 'draft' });
    await Job.updateOne({ _id: future }, { publishedAt: new Date(Date.now() + 60000) });
    await Job.updateOne({ _id: expired }, { expiresAt: new Date(Date.now() - 1000) });
    for (const target of [jobId, draft, future, expired, 'ffffffffffffffffffffffff']) {
      await post(maya, { jobId: target }, 404);
    }
    assert.equal((await get(maya, id)).application.job, null);
    const row = (await edit(maya, id, { status: 'withdrawn' })).application;
    assert.equal(row.job, null);
    assert.equal(row.status, 'withdrawn');
    assert.equal((await list(maya, '?status=withdrawn')).applications[0].jobId, jobId);
  });
});
