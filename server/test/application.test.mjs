import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Application from '../models/Application.mjs';
import Profile from '../models/Profile.mjs';
import Job from '../models/Job.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/applications.json', import.meta.url), 'utf8'));
const { _id, profileId, jobId, appliedAt } = rows[0];
const base = { profileId, jobId, appliedAt };

test('all three applications retain their IDs, statuses, notes and dates', async () => {
  assert.equal(Application.collection.name, 'applications');
  assert.equal(rows.length, 3);
  for (const row of rows) {
    const doc = new Application(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
  assert.equal(Application.schema.path('profileId').options.ref, Profile.modelName);
  assert.equal(Application.schema.path('jobId').options.ref, Job.modelName);
});

test('manual applications default to applied and support all seven statuses', async () => {
  const doc = new Application(base);
  await doc.validate();
  assert.equal(doc.status, 'applied');
  assert.equal(doc.source, 'manual');
  for (const status of ['applied', 'underReview', 'interview', 'offered', 'accepted', 'rejected', 'withdrawn']) {
    await new Application({ ...base, status }).validate();
  }
});

test('reject missing references, invalid dates, blank notes and unsupported values', async () => {
  for (const field of [
    { profileId: undefined }, { jobId: undefined }, { profileId: 'bad' }, { jobId: 'bad' },
    { appliedAt: undefined }, { appliedAt: 'invalid' }, { notes: '   ' },
    { status: 'bookmarked' }, { source: 'externalClick' }
  ]) {
    await assert.rejects(new Application({ ...base, ...field }).validate(), { name: 'ValidationError' });
  }
});

test('one unique profile/job pair per application, with immutable references', () => {
  const unique = Application.schema.indexes().filter(([, options]) => options.unique);
  assert.deepEqual(unique.map(([keys]) => keys), [{ profileId: 1, jobId: 1 }]);
  const doc = Application.hydrate(rows[0]);
  doc.profileId = rows[1].profileId;
  doc.jobId = rows[1].jobId;
  assert.deepEqual(doc.toObject(), rows[0]);
});

test('manual entry checks both references and ignores forged owner, source and timestamps', async t => {
  t.mock.method(Profile.collection, 'findOne', async ({ _id }) => _id.equals(profileId) ? { _id } : null);
  t.mock.method(Job.collection, 'findOne', async ({ _id }) => _id.equals(jobId) ? { _id } : null);
  const insert = t.mock.method(Application.collection, 'insertOne', async () => ({ acknowledged: true }));
  await assert.rejects(Application.recordForProfile(rows[1].profileId, base), /unknown profile/);
  await assert.rejects(Application.recordForProfile(profileId, rows[1]), /unknown job/);
  assert.equal(insert.mock.callCount(), 0);
  const doc = await Application.recordForProfile(profileId, {
    ...base, profileId: rows[1].profileId, source: 'employer', notes: ' Sent CV ',
    createdAt: new Date(0)
  });
  assert.equal(insert.mock.callCount(), 1);
  assert.ok(doc.profileId.equals(profileId));
  assert.equal(doc.source, 'manual');
  assert.equal(doc.status, 'applied');
  assert.equal(doc.notes, 'Sent CV');
  assert.deepEqual(doc.appliedAt, appliedAt);
  assert.ok(doc.createdAt.getTime() > 0);
});

test('dashboard query filters by profile and sorts by submission date', () => {
  const query = Application.forProfile(profileId);
  assert.deepEqual(query.getFilter(), { profileId });
  assert.deepEqual(query.getOptions().sort, { appliedAt: -1, _id: -1 });
});

test('status edits target only the owner’s record and never create an application', async t => {
  t.mock.method(Application.collection, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(options.returnDocument, 'after');
    assert.ok(!options.upsert);
    assert.equal(update.$set.status, 'interview');
    assert.equal(update.$set.source, 'manual');
    assert.equal(update.$set.appliedAt, undefined);
    return rows.find(row => row.profileId.equals(filter.profileId) && row._id.equals(filter._id)) ?? null;
  });
  const other = await Application.updateStatusForProfile(rows[1].profileId, _id, 'interview');
  assert.equal(other, null);
  const own = await Application.updateStatusForProfile(profileId, _id, 'interview');
  assert.ok(own._id.equals(_id));
});

test('reject unsafe filters and invalid status edits before dispatching a query', () => {
  for (const value of [null, undefined, '', { $ne: null }]) {
    assert.throws(() => Application.forProfile(value), TypeError);
    assert.throws(() => Application.recordForProfile(value, base), TypeError);
    assert.throws(() => Application.updateStatusForProfile(value, _id, 'accepted'), TypeError);
    assert.throws(() => Application.updateStatusForProfile(profileId, value, 'accepted'), TypeError);
    assert.throws(() => Application.updateStatusForProfile(profileId, _id, value), TypeError);
  }
});
