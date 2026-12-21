import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Profile from '../models/Profile.mjs';
import Skill from '../models/Skill.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/profiles.json', import.meta.url), 'utf8'));
const identity = { authProvider: 'mock', authSubject: 'applicant', displayName: 'Alex', email: 'alex@example.org' };
const skillId = rows[0].skills[0].skillId;
const profile = fields => new Profile({ ...identity, ...fields });
const invalid = fields => assert.rejects(profile(fields).validate(), { name: 'ValidationError' });

test('all three profiles retain the original MongoDB document structure', async () => {
  assert.equal(Profile.collection.name, 'profiles');
  assert.equal(rows.length, 3);
  for (const row of rows) {
    const doc = new Profile(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
});

test('require login identity, name, valid email and HTTPS portfolio links', async () => {
  for (const key of Object.keys(identity)) await invalid({ [key]: '  ' });
  await invalid({ email: 'invalid' });
  await invalid({ portfolioUrl: 'http://example.org' });
  await invalid({ location: ' ' });
  assert.ok(Profile.schema.indexes().some(([keys, opts]) =>
    opts.unique && keys.authProvider === 1 && keys.authSubject === 1));
});

test('ordinary JSON output excludes private account fields', () => {
  const output = JSON.parse(JSON.stringify(profile({})));
  assert.equal(output.displayName, 'Alex');
  for (const key of ['authSubject', 'authProvider', 'email']) assert.ok(!(key in output));
});

test('distinguish no experience from undisclosed experience', async () => {
  const doc = profile({});
  await doc.validate();
  assert.equal(doc.experienceMonths, null);
  assert.equal(doc.skills.length, 0);
  assert.equal(doc.qualifications.length, 0);
  assert.equal(profile({ experienceMonths: 0 }).experienceMonths, 0);
  for (const experienceMonths of [-1, 0.5, 2147483648]) await invalid({ experienceMonths });
});

test('accept optional proficiency, reject duplicate or malformed skills', async () => {
  const doc = profile({ skills: [{ skillId }] });
  await doc.validate();
  assert.equal(doc.skills[0].level, null);
  for (const level of [0, 4, 1.5]) await invalid({ skills: [{ skillId, level }] });
  for (const skills of [[{ skillId }, { skillId: String(skillId) }], [{}], [null], [{ skillId: 'JS' }], { skillId }]) {
    await invalid({ skills });
  }
});

test('qualifications require a kind, title and chronological dates', async () => {
  const valid = { kind: 'certification', title: 'Web', awardedAt: '2026-01-01', expiresAt: '2027-01-01' };
  await profile({ qualifications: [valid] }).validate();
  for (const change of [{ kind: 'skill' }, { title: ' ' }, { expiresAt: '2025-01-01' }, { expiresAt: valid.awardedAt }]) {
    await invalid({ qualifications: [{ ...valid, ...change }] });
  }
  await invalid({ qualifications: [null] });
  await invalid({ qualifications: valid });
});

test('save checks referenced IDs before writing, using mocked collections', async t => {
  const count = t.mock.method(Skill.collection, 'countDocuments', async filter =>
    filter._id.$in.filter(id => id.equals(skillId)).length);
  const write = t.mock.method(Profile.collection, 'insertOne', async () => ({ acknowledged: true }));
  await assert.rejects(new Profile(rows[0]).save(), /unknown skill/);
  assert.equal(write.mock.callCount(), 0);
  await profile({ skills: [{ skillId, level: 3 }] }).save();
  assert.equal(count.mock.callCount(), 2);
  assert.equal(write.mock.callCount(), 1);
});
