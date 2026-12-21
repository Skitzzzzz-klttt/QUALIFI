import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import SavedJob from '../models/SavedJob.mjs';
import Profile from '../models/Profile.mjs';
import Job from '../models/Job.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/savedJobs.json', import.meta.url), 'utf8'));
const { profileId, jobId } = rows[0];

test('all seven bookmarks retain their references and original save dates', async () => {
  assert.equal(SavedJob.collection.name, 'savedJobs');
  assert.equal(rows.length, 7);
  for (const row of rows) {
    const bookmark = new SavedJob(row);
    await bookmark.validate();
    assert.deepEqual(bookmark.toObject(), row);
  }
  assert.equal(SavedJob.schema.path('profileId').options.ref, Profile.modelName);
  assert.equal(SavedJob.schema.path('jobId').options.ref, Job.modelName);
});

test('both references must be present and valid', async () => {
  for (const input of [{ profileId }, { jobId }, { profileId, jobId: 'unknown' }, { profileId: 'bad', jobId }]) {
    await assert.rejects(new SavedJob(input).validate(), { name: 'ValidationError' });
  }
});

test('the unique index covers the pair, allowing two applicants to save the same job', () => {
  const unique = SavedJob.schema.indexes().filter(([, options]) => options.unique);
  assert.deepEqual(unique.map(([keys]) => keys), [{ profileId: 1, jobId: 1 }]);
  const owners = rows.filter(row => row.jobId.equals(jobId)).map(row => String(row.profileId));
  assert.equal(new Set(owners).size, 2);
});

test('an existing bookmark cannot be reassigned to another applicant or job', () => {
  const bookmark = SavedJob.hydrate(rows[0]);
  bookmark.profileId = new BSON.ObjectId();
  bookmark.jobId = new BSON.ObjectId();
  assert.deepEqual(bookmark.toObject(), rows[0]);
});

test('save verifies both references before inserting a timestamped bookmark', async t => {
  t.mock.method(Profile.collection, 'findOne', async ({ _id }) => _id.equals(profileId) ? { _id } : null);
  t.mock.method(Job.collection, 'findOne', async ({ _id }) => _id.equals(jobId) ? { _id } : null);
  const insert = t.mock.method(SavedJob.collection, 'insertOne', async () => ({ acknowledged: true }));
  await assert.rejects(SavedJob.create({ profileId: new BSON.ObjectId(), jobId }), /unknown profile/);
  await assert.rejects(SavedJob.create({ profileId, jobId: new BSON.ObjectId() }), /unknown job/);
  assert.equal(insert.mock.callCount(), 0);
  const saved = await SavedJob.create({ profileId, jobId });
  assert.ok(saved.createdAt instanceof Date);
  assert.equal(insert.mock.callCount(), 1);
});

test('list scopes results to one profile and breaks timestamp ties consistently', () => {
  const query = SavedJob.forProfile(profileId);
  assert.deepEqual(query.getFilter(), { profileId });
  assert.deepEqual(query.getOptions().sort, { createdAt: -1, _id: -1 });
});

test('removing a bookmark targets only the selected profile and job in savedJobs', async t => {
  const remove = t.mock.method(SavedJob.collection, 'deleteOne', async () => ({ deletedCount: 1 }));
  await SavedJob.removeForProfile(String(profileId), String(jobId));
  assert.deepEqual(remove.mock.calls[0].arguments[0], { profileId, jobId });
});

test('missing IDs and query operators cannot widen the list or delete filters', () => {
  for (const invalid of [undefined, null, '', { $ne: null }]) {
    assert.throws(() => SavedJob.forProfile(invalid), TypeError);
    assert.throws(() => SavedJob.removeForProfile(invalid, jobId), TypeError);
    assert.throws(() => SavedJob.removeForProfile(profileId, invalid), TypeError);
  }
});
