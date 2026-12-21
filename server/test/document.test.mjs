import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Document from '../models/Document.mjs';
import Profile from '../models/Profile.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/documents.json', import.meta.url), 'utf8'));
const { profileId, _id } = rows[0];

test('all four private PDF records round-trip and hide storage keys in JSON', async () => {
  assert.equal(Document.collection.name, 'documents');
  assert.equal(rows.length, 4);
  for (const row of rows) {
    const doc = new Document(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
    assert.equal(JSON.parse(JSON.stringify(doc)).storageKey, undefined);
  }
  assert.equal(Document.schema.path('storageKey').options.select, false);
  assert.ok(Document.schema.indexes().some(([keys, opts]) => keys.storageKey === 1 && opts.unique));
});

test('document metadata requires valid PDF names, keys and integer sizes up to 5 MiB', async () => {
  const max = 5 * 1024 * 1024;
  for (const sizeBytes of [1, max]) await new Document({ ...rows[0], sizeBytes }).validate();
  for (const change of [
    { profileId: null }, { kind: 'other' }, { originalName: 'resume.png' }, { originalName: '../file.pdf' },
    { mimeType: 'image/png' }, { storageKey: '' }, { storageKey: 'private/../file.pdf' },
    { sizeBytes: 0 }, { sizeBytes: max + 1 }, { sizeBytes: 1.5 }
  ]) {
    await assert.rejects(new Document({ ...rows[0], ...change }).validate(), { name: 'ValidationError' });
  }
});

test('server creates distinct storage keys, ignores owner overrides and checks the profile', async t => {
  const doc = Document.prepareForProfile(profileId, rows[3]);
  assert.ok(doc.profileId.equals(profileId));
  assert.notEqual(doc.storageKey, rows[3].storageKey);
  assert.notEqual(doc.storageKey, Document.prepareForProfile(profileId, rows[3]).storageKey);
  t.mock.method(Profile.collection, 'findOne', async () => null);
  const insert = t.mock.method(Document.collection, 'insertOne', assert.fail);
  await assert.rejects(doc.save(), /unknown profile/);
  assert.equal(insert.mock.callCount(), 0);
});

test('download lookup includes the owner, listing excludes the key and rejects unsafe IDs', async t => {
  const other = rows[3].profileId;
  t.mock.method(Document.collection, 'findOne', async (filter, options) => {
    assert.ok(filter._id.equals(_id));
    assert.notEqual(options.projection?.storageKey, 0);
    return profileId.equals(filter.profileId) ? rows[0] : null;
  });
  assert.equal(await Document.forDownload(other, _id), null);
  assert.equal((await Document.forDownload(profileId, _id)).storageKey, rows[0].storageKey);
  assert.deepEqual(Document.forProfile(profileId).getFilter(), { profileId });
  assert.throws(() => Document.forDownload(profileId, { $ne: null }), TypeError);
  assert.throws(() => Document.forProfile(undefined), TypeError);
});
