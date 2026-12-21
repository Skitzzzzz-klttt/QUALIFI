import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import LearningProgress from '../models/LearningProgress.mjs';
import Profile from '../models/Profile.mjs';
import Course from '../models/Course.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/learningProgress.json', import.meta.url), 'utf8'));
const { profileId, courseId, startedAt } = rows[0];
const base = { profileId, courseId };

test('learningProgress preserves all four sample documents and declares one record per profile/course', async () => {
  assert.equal(LearningProgress.collection.name, 'learningProgress');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    const doc = new LearningProgress(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
  assert.deepEqual(LearningProgress.schema.indexes().filter(([, opts]) => opts.unique).map(([keys]) => keys),
    [{ profileId: 1, courseId: 1 }]);
});

test('progress validates each status and allows completed courses without a known start', async () => {
  const completedAt = new Date('2026-12-09');
  await new LearningProgress({ ...base, status: 'completed', completedAt }).validate();
  for (const change of [
    { profileId: null }, { courseId: 'bad' }, { status: 'paused' }, { startedAt }, { completedAt },
    { status: 'inProgress' }, { status: 'inProgress', startedAt, completedAt }, { status: 'completed' },
    { status: 'completed', startedAt, completedAt: new Date(0) }
  ]) {
    await assert.rejects(new LearningProgress({ ...base, ...change }).validate(), { name: 'ValidationError' });
  }
});

test('planning a course checks both references before inserting', async t => {
  t.mock.method(Profile.collection, 'findOne', async ({ _id }) => _id.equals(profileId) ? { _id } : null);
  t.mock.method(Course.collection, 'findOne', async ({ _id }) => _id.equals(courseId) ? { _id } : null);
  const insert = t.mock.method(LearningProgress.collection, 'insertOne', async () => ({ acknowledged: true }));
  await assert.rejects(LearningProgress.planForProfile(new BSON.ObjectId(), courseId), /unknown profile/);
  await assert.rejects(LearningProgress.planForProfile(profileId, new BSON.ObjectId()), /unknown course/);
  assert.equal(insert.mock.callCount(), 0);
  const result = await LearningProgress.planForProfile(profileId, courseId);
  assert.equal(result.status, 'planned');
  assert.equal(insert.mock.callCount(), 1);
});

test('status updates preserve the original start and never update proficiency', async t => {
  let stored = { ...rows[1] };
  const profileWrite = t.mock.method(Profile.collection, 'updateOne', assert.fail);
  t.mock.method(LearningProgress.collection, 'findOne', async filter =>
    profileId.equals(filter.profileId) && stored.courseId.equals(filter.courseId) ? { ...stored } : null);
  const writes = t.mock.method(LearningProgress.collection, 'updateOne', async (filter, update) => {
    assert.ok(stored._id.equals(filter._id));
    assert.ok(stored.profileId.equals(filter.profileId));
    assert.equal(filter.status, stored.status);
    assert.deepEqual(filter.updatedAt, stored.updatedAt);
    Object.assign(stored, update.$set);
    for (const key of Object.keys(update.$unset ?? {})) delete stored[key];
    return { matchedCount: 1 };
  });
  const change = status => LearningProgress.updateStatusForProfile(profileId, stored.courseId, status);
  await assert.rejects(change('invalid'), TypeError);
  assert.equal(await LearningProgress.updateStatusForProfile(rows[2].profileId, stored.courseId, 'completed'), null);
  const start = await change('inProgress');
  assert.ok(start.startedAt instanceof Date);
  const done = await change('completed');
  assert.deepEqual(done.startedAt, start.startedAt);
  assert.ok(done.completedAt >= start.startedAt);
  assert.deepEqual((await change('completed')).completedAt, done.completedAt);
  assert.equal(writes.mock.callCount(), 2);
  await change('planned');
  assert.equal(stored.startedAt, undefined);
  assert.equal(stored.completedAt, undefined);
  assert.equal(profileWrite.mock.callCount(), 0);
});

test('stale progress changes fail instead of overwriting a newer status', async t => {
  t.mock.method(LearningProgress.collection, 'findOne', async () => ({ ...rows[0] }));
  t.mock.method(LearningProgress.collection, 'updateOne', async filter => {
    assert.equal(filter.status, 'inProgress');
    assert.deepEqual(filter.updatedAt, rows[0].updatedAt);
    return { matchedCount: 0, modifiedCount: 0 };
  });
  await assert.rejects(LearningProgress.updateStatusForProfile(profileId, courseId, 'planned'),
    { name: 'DocumentNotFoundError' });
});
