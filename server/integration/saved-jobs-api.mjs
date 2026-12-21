import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Job from '../models/Job.mjs';
import SavedJob from '../models/SavedJob.mjs';
import Application from '../models/Application.mjs';

test('private bookmarks over HTTP with isolated MongoDB', async t => {
  const path = '/saved-jobs';
  const { register, request } = await startTracker(t, path);
  const list = async (who, query = '') => (await request('GET', path + query, who.cookie)).data;
  const save = (who, jobId, status = 201) => request('POST', path, who.cookie, { jobId }, status);
  const remove = (who, id, status = 204) => request('DELETE', path + '/' + id, who.cookie, undefined, status);
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { jobs } = (await request('GET', '/jobs')).data;
  const [first, second, third, fourth, fifth] = jobs.map(job => job._id);

  await t.test('reject malformed IDs, extra owner fields and invalid pagination', async () => {
    for (const body of [{}, { jobId: 'bad' }, { jobId: { $ne: null } }, { jobId: [first] },
      { jobId: first, profileId: sam.id }]) await request('POST', path, maya.cookie, body, 400);
    for (const query of ['?profileId=' + sam.id, '?limit=51', '?page=0', '?page=1&page=2']) {
      await request('GET', path + query, maya.cookie, undefined, 400);
    }
    await remove(maya, 'bad', 400);
    await remove(maya, first + '?profileId=' + sam.id, 400);
    await request('DELETE', path + '/' + first, maya.cookie, { profileId: sam.id }, 400);
    assert.deepEqual(await list(maya), { savedJobs: [], hasMore: false });
  });

  await t.test('simultaneous saves produce one bookmark and one conflict', async () => {
    const requests = await Promise.all([save(maya, first, null), save(maya, first, null)]);
    assert.deepEqual(requests.map(r => r.status).sort(), [201, 409]);
    const created = requests.find(r => r.status === 201).data.savedJob;
    assert.equal(created.jobId, first);
    assert.ok(Number.isFinite(Date.parse(created.createdAt)));
    assert.deepEqual(await list(maya), { savedJobs: [{ ...created, job: jobs[0] }], hasMore: false });
    assert.equal(await SavedJob.countDocuments(), 1);
  });

  await t.test('two owners can independently save the same job and cannot remove each other’s bookmark', async () => {
    assert.deepEqual((await list(sam)).savedJobs, []);
    await remove(sam, first, 404);
    await save(sam, first);
    await remove(sam, first);
    await remove(sam, first, 404);
    assert.equal((await list(maya)).savedJobs.length, 1);
    assert.equal((await list(sam)).savedJobs.length, 0);
  });

  await t.test('newest first, paginated, and still saved after signing back in', async () => {
    await save(maya, second);
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await request('GET', path, maya.cookie, undefined, 401);
    maya.cookie = (await request('POST', '/auth/login', null, maya.credentials)).cookie;
    const page1 = await list(maya, '?limit=1');
    const page2 = await list(maya, '?limit=1&page=2');
    assert.equal(page1.hasMore, true);
    assert.equal(page1.savedJobs[0].jobId, second);
    assert.equal(page2.hasMore, false);
    assert.equal(page2.savedJobs[0].jobId, first);
  });

  await t.test('removing a bookmark leaves both the listing and application history intact', async () => {
    const application = await Application.recordForProfile(maya.id, { jobId: first, appliedAt: new Date() });
    await remove(maya, first);
    assert.ok(await Application.exists({ _id: application.id, profileId: maya.id, jobId: first }));
    assert.equal((await request('GET', '/jobs/' + first)).data.job._id, first);
    assert.deepEqual((await list(maya)).savedJobs.map(row => row.jobId), [second]);
  });

  await t.test('unavailable listings cannot be saved and old bookmarks remain removable', async () => {
    await Job.updateOne({ _id: second }, { status: 'closed' });
    await Job.updateOne({ _id: third }, { status: 'draft' });
    await Job.updateOne({ _id: fourth }, { publishedAt: new Date(Date.now() + 60000) });
    await Job.updateOne({ _id: fifth }, { expiresAt: new Date(Date.now() - 1000) });
    for (const id of [second, third, fourth, fifth, 'ffffffffffffffffffffffff']) await save(sam, id, 404);
    const [row] = (await list(maya)).savedJobs;
    assert.equal(row.jobId, second);
    assert.equal(row.job, null);
    await remove(maya, second);
    assert.deepEqual((await list(maya)).savedJobs, []);
  });
});
