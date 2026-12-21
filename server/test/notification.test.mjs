import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Notification from '../models/Notification.mjs';
import Profile from '../models/Profile.mjs';
import Job from '../models/Job.mjs';
import Application from '../models/Application.mjs';
import LearningProgress from '../models/LearningProgress.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/notifications.json', import.meta.url), 'utf8'));
const { _id, profileId } = rows[1];

test('all four notifications retain their fields and event keys are unique per recipient', async () => {
  assert.equal(Notification.collection.name, 'notifications');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    const doc = new Notification(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
  assert.deepEqual(Notification.schema.indexes().filter(([, options]) => options.unique).map(([keys]) => keys),
    [{ profileId: 1, eventKey: 1 }]);
});

test('notifications require a valid event, target and message, and start unread', async () => {
  assert.equal(new Notification({ ...rows[0], readAt: undefined }).readAt, null);
  for (const change of [
    { profileId: null }, { type: 'unknown' }, { targetId: 'bad' }, { eventKey: ' ' },
    { message: '' }, { readAt: 'invalid' }
  ]) {
    await assert.rejects(new Notification({ ...rows[0], ...change }).validate(), { name: 'ValidationError' });
  }
});

test('notifications resolve the correct target type and require ownership for private targets', async t => {
  t.mock.method(Profile.collection, 'findOne', async filter => ({ _id: filter._id }));
  const insert = t.mock.method(Notification.collection, 'insertOne', async () => ({ acknowledged: true }));
  for (const [row, model] of [[rows[0], Job], [rows[1], Application], [rows[2], LearningProgress]]) {
    t.mock.method(model.collection, 'findOne', async filter => {
      if (model === Job) assert.equal(filter.profileId, undefined);
      else if (!row.profileId.equals(filter.profileId)) return null;
      return row.targetId.equals(filter._id) ? { _id: row.targetId } : null;
    });
    const doc = new Notification(row);
    assert.equal(Notification.schema.path('targetId').options.ref.call(doc), model.modelName);
    await doc.save();
    await assert.rejects(Notification.create({ ...row, targetId: new BSON.ObjectId() }), /target is missing/);
    if (model !== Job) {
      await assert.rejects(Notification.create({ ...row, profileId: rows[3].profileId }), /another profile/);
    }
  }
  assert.equal(insert.mock.callCount(), 3);
});

test('unread list and read receipts are scoped to the recipient and preserve first read time', async t => {
  const query = Notification.unreadForProfile(profileId);
  assert.deepEqual(query.getFilter(), { profileId, readAt: null });
  assert.deepEqual(query.getOptions().sort, { createdAt: -1, _id: -1 });
  const stored = { ...rows[1] };
  t.mock.method(Notification.collection, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(options.returnDocument, 'after');
    assert.ok(!options.upsert);
    assert.ok(_id.equals(filter._id));
    assert.equal(filter.readAt, null);
    if (!profileId.equals(filter.profileId) || stored.readAt !== filter.readAt) return null;
    stored.readAt = update.$set.readAt;
    return stored;
  });
  assert.equal(await Notification.markReadForProfile(rows[3].profileId, _id), null);
  const receipt = await Notification.markReadForProfile(profileId, _id);
  assert.ok(receipt.readAt instanceof Date);
  assert.equal(await Notification.markReadForProfile(profileId, _id), null);
  assert.deepEqual(receipt.readAt, stored.readAt);
});

test('unsafe IDs cannot broaden recipient filters', () => {
  for (const invalid of [null, undefined, { $ne: null }, '']) {
    assert.throws(() => Notification.markReadForProfile(invalid, _id), TypeError);
    assert.throws(() => Notification.markReadForProfile(profileId, invalid), TypeError);
    assert.throws(() => Notification.unreadForProfile(invalid), TypeError);
  }
});
