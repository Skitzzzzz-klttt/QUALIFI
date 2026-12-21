import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Course from '../models/Course.mjs';
import Skill from '../models/Skill.mjs';

function sample(name) {
  return BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/' + name + '.json', import.meta.url), 'utf8'));
}
const courses = sample('courses');
const lookup = Skill.buildLookup(sample('skills'));
const entry = { skillId: lookup('JS'), explanation: 'Validate form inputs.' };
const base = {
  title: 'Forms', provider: 'Demo', url: 'https://example.org/forms',
  resourceType: 'tutorial', lastCheckedAt: new Date('2026-12-02'),
  isActive: true, coverage: [entry]
};
const create = fields => new Course({ ...base, ...fields });
const invalid = fields => assert.rejects(create(fields).validate(), { name: 'ValidationError' });

test('all six resources preserve their IDs, timestamps and per-skill explanations', async () => {
  assert.equal(Course.collection.name, 'courses');
  assert.equal(courses.length, 6);
  for (const row of courses) {
    const doc = new Course(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
});

test('require listing fields, a check date and an explicit active flag', async () => {
  for (const key of Object.keys(base)) await invalid({ [key]: undefined });
  for (const key of ['title', 'provider']) await invalid({ [key]: '   ' });
  await invalid({ lastCheckedAt: 'invalid' });
  await invalid({ resourceType: 'other' });
  await create({ resourceType: 'certification', isActive: false }).validate();
});

test('trim HTTPS links and declare a unique URL index', async () => {
  const doc = create({ url: '  https://example.org/path  ' });
  await doc.validate();
  assert.equal(doc.url, 'https://example.org/path');
  for (const url of ['http://example.org', 'not a URL', 'javascript:void(0)']) await invalid({ url });
  assert.ok(Course.schema.indexes().some(([keys, opts]) => keys.url === 1 && opts.unique));
});

test('reject missing, malformed, unexplained or duplicate skill entries', async () => {
  for (const coverage of [null, [], entry, [null], [{}], [{ skillId: entry.skillId }],
    [{ ...entry, explanation: ' ' }], [{ ...entry, skillId: 'JS' }],
    [entry, { ...entry, skillId: String(entry.skillId) }]]) {
    await invalid({ coverage });
  }
});

test('the recommendation query requests only active courses for the supplied skill IDs', () => {
  for (const ids of [[], [lookup('JS')], [lookup('HTML'), lookup('CSS')]]) {
    assert.deepEqual(Course.forSkills(ids).getFilter(), {
      isActive: true, 'coverage.skillId': { $in: ids }
    });
  }
});

test('the demo JavaScript gap leads to the matching tutorial and explanation', () => {
  const id = lookup('JavaScript');
  const matches = courses.filter(row => row.isActive && row.coverage.some(c => c.skillId.equals(id)));
  assert.deepEqual(matches.map(row => row.title), ['JavaScript Forms Lab']);
  assert.match(matches[0].coverage.find(c => c.skillId.equals(id)).explanation, /event listeners/);
});

test('save checks all skill references together before writing, using mocked collections', async t => {
  const count = t.mock.method(Skill.collection, 'countDocuments', async filter =>
    filter._id.$in.filter(id => id.equals(entry.skillId)).length);
  const write = t.mock.method(Course.collection, 'insertOne', async () => ({ acknowledged: true }));
  const missing = { ...entry, skillId: new BSON.ObjectId() };
  await assert.rejects(create({ coverage: [entry, missing] }).save(), /unknown skill/);
  assert.equal(write.mock.callCount(), 0);
  await create({}).save();
  assert.equal(count.mock.callCount(), 2);
  assert.equal(write.mock.callCount(), 1);
});
