import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Notification from '../models/Notification.mjs';
import Job from '../models/Job.mjs';
import Course from '../models/Course.mjs';

test('private in-app alerts over HTTP with temporary MongoDB', async t => {
  const path = '/notifications';
  const { request, register } = await startTracker(t, path, { withCourses: true });
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { jobs } = (await request('GET', '/jobs')).data;
  const content = jobs.find(job => job.title === 'Web Content Assistant');
  const junior = jobs.find(job => job.title === 'Junior Frontend Developer');
  const { skills } = (await request('GET', '/skills')).data;
  const add = async (who, name, level) => request('POST', '/profile/skills', who.cookie,
    { skillId: skills.find(s => s.name === name)._id, level }, 201);
  async function call(who, method, suffix, body, expected = 200) {
    const { data } = await request(method, path + suffix, who.cookie, body, expected);
    assert.doesNotMatch(JSON.stringify(data), /"eventKey"|"notes"|private text/);
    return data;
  }
  const list = (who = maya, query = '') => call(who, 'GET', query);
  const sync = who => call(who, 'POST', '/sync', {});
  const read = (who, id, code) => call(who, 'PATCH', '/' + id + '/read', {}, code);
  const all = who => call(who, 'PATCH', '/read-all', {});
  const detail = (id, who = maya, code) => call(who, 'GET', '/' + id, undefined, code);
  let jobAlert, appAlert, receipt;

  await t.test('reject forged events, filters, owners and read times', async () => {
    for (const query of ['?type=bad', '?unread=no', '?type=newJob&type=milestone', '?unread=true&unread=true',
      '?profileId=x', '?page=0', '?limit=51', '/bad', '/900000000000000000000001?profileId=x']) {
      await call(maya, 'GET', query, undefined, 400);
    }
    for (const [method, url] of [['POST', '/sync'], ['PATCH', '/read-all'], ['PATCH', '/900000000000000000000001/read']]) {
      for (const body of [[], { profileId: sam.id }, { readAt: null }, { targetId: junior._id, message: 'fake' }]) {
        await call(maya, method, url, body, 400);
      }
      await call(maya, method, url + '?profileId=x', {}, 400);
    }
    await call(maya, 'POST', '', { message: 'fake' }, 400);
    assert.deepEqual(await list(), { notifications: [], hasMore: false, unreadCount: 0 });
    assert.equal((await sync(maya)).created, 0);
  });

  await t.test('concurrent checks deliver one full required-skill match per recipient', async () => {
    for (const who of [maya, sam]) {
      await add(who, 'HTML', 2);
      await add(who, 'CSS', 2);
    }
    await add(maya, 'JavaScript', 1);
    const checks = await Promise.all([sync(maya), sync(maya)]);
    assert.equal(checks[0].created + checks[1].created, 1);
    const result = await list();
    assert.equal(result.unreadCount, 1);
    jobAlert = result.notifications[0];
    assert.equal(jobAlert.type, 'newJob');
    assert.equal(jobAlert.targetId, content._id);
    assert.match(jobAlert.message, /Web Content Assistant/);
    assert.equal(jobAlert.readAt, null);
    assert.equal((await detail(jobAlert._id)).target._id, content._id);
    assert.equal((await list(sam)).unreadCount, 0);
    assert.equal((await sync(sam)).created, 1);
    assert.equal((await sync(maya)).created, 0);
  });

  await t.test('ownership, first read time, repeat reads and mailbox isolation', async () => {
    await detail(jobAlert._id, sam, 404);
    await read(sam, jobAlert._id, 404);
    assert.equal((await list()).unreadCount, 1);
    receipt = (await read(maya, jobAlert._id)).notification;
    assert.ok(Date.parse(receipt.readAt));
    assert.deepEqual((await read(maya, jobAlert._id)).notification, receipt);
    assert.deepEqual(await sync(maya), { created: 0, unreadCount: 0 });
    assert.equal((await list(sam)).unreadCount, 1);
  });

  await t.test('only real manual status changes send updates, without private notes', async () => {
    const { application } = (await request('POST', '/applications', maya.cookie, { jobId: junior._id }, 201)).data;
    const edit = body => request('PATCH', '/applications/' + application._id, maya.cookie, body);
    await edit({ status: 'applied' });
    await edit({ notes: 'private text' });
    assert.equal((await list()).unreadCount, 0);
    await edit({ status: 'underReview' });
    await edit({ status: 'underReview', notes: 'private text' });
    const updates = await list(maya, '?type=applicationUpdate');
    assert.equal(updates.notifications.length, 1);
    appAlert = updates.notifications[0];
    assert.match(appAlert.message, /You marked.*under review/);
    assert.equal(appAlert.targetId, application._id);
    assert.equal((await detail(appAlert._id)).target.status, 'underReview');
    await detail(appAlert._id, sam, 404);
    await edit({ status: 'interview' });
    assert.equal((await detail(appAlert._id)).target.status, 'interview');
    assert.equal((await list()).unreadCount, 2);
  });

  await t.test('completion targets the progress record and retries do not duplicate it', async () => {
    const course = await Course.findOne({ title: 'JavaScript Forms Lab' });
    const { progress } = (await request('POST', '/learning-progress', maya.cookie, { courseId: course.id }, 201)).data;
    const status = value => request('PATCH', '/learning-progress/' + course.id, maya.cookie, { status: value });
    await status('inProgress');
    assert.equal((await list()).unreadCount, 2);
    await status('completed');
    await status('completed');
    const result = await list(maya, '?type=milestone&unread=true');
    assert.equal(result.notifications.length, 1);
    const row = result.notifications[0];
    assert.equal(row.targetId, progress._id);
    assert.match(row.message, /JavaScript Forms Lab/);
    assert.equal((await detail(row._id)).target.courseId, course.id);
    assert.equal(result.unreadCount, 3);
    await detail(row._id, sam, 404);
    await read(sam, row._id, 404);
  });

  await t.test('newest first, filtering, global counts, pagination and mark all read', async () => {
    const first = await list(maya, '?limit=1');
    assert.equal(first.hasMore, true);
    assert.equal(first.notifications[0].type, 'milestone');
    assert.equal((await list(maya, '?limit=1&page=2')).notifications[0].type, 'applicationUpdate');
    assert.deepEqual((await list(maya, '?unread=false')).notifications, [receipt]);
    assert.deepEqual(await all(maya), { marked: 3, unreadCount: 0 });
    assert.deepEqual(await all(maya), { marked: 0, unreadCount: 0 });
    assert.deepEqual((await detail(jobAlert._id)).notification, receipt);
    assert.equal((await list(sam)).unreadCount, 1);
    assert.equal((await list(maya, '?unread=true')).notifications.length, 0);
  });

  await t.test('closed listings disappear as targets and new matches require confirmed levels', async () => {
    await Job.updateOne({ _id: content._id }, { status: 'closed' });
    assert.equal((await detail(jobAlert._id)).target, null);
    const js = skills.find(s => s.name === 'JavaScript');
    const change = level => request('PATCH', '/profile/skills/' + js._id, maya.cookie, { level });
    await change(null);
    assert.equal((await sync(maya)).created, 0);
    await change(2);
    await Job.updateOne({ _id: junior._id }, { expiresAt: new Date(Date.now() - 1) });
    assert.equal((await sync(maya)).created, 0);
    await Job.updateOne({ _id: junior._id }, { $unset: { expiresAt: 1 } });
    assert.deepEqual(await sync(maya), { created: 1, unreadCount: 1 });
    assert.equal((await list()).notifications[0].targetId, junior._id);
  });

  await t.test('receipts persist across sign-out and login to the same account', async () => {
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await request('GET', path, maya.cookie, undefined, 401);
    maya.cookie = (await request('POST', '/auth/login', null, maya.credentials)).cookie;
    assert.equal((await list()).unreadCount, 1);
    assert.deepEqual((await detail(jobAlert._id)).notification, receipt);
    assert.equal(await Notification.countDocuments({ profileId: maya.id }), 5);
  });
});
