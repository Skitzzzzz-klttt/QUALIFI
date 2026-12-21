import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Job from '../models/Job.mjs';
import Skill from '../models/Skill.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/jobs.json', import.meta.url), 'utf8'));
const base = {
  title: 'Developer', company: 'Example', description: 'Build forms',
  location: 'Dubai', industry: 'Software', applicationUrl: 'https://example.org/apply'
};
const create = fields => new Job({ ...base, ...fields });
const invalid = fields => assert.rejects(create(fields).validate(), { name: 'ValidationError' });
const requirement = rows[0].requirements[0];
const pay = { minimum: '12.50', maximum: '12.50', currency: 'aed', period: 'hour' };

test('all five listings preserve Decimal128, dates, IDs and embedded fields', async () => {
  assert.equal(Job.collection.name, 'jobs');
  assert.equal(rows.length, 5);
  for (const row of rows) {
    const doc = new Job(row);
    await doc.validate();
    assert.deepEqual(doc.toObject(), row);
  }
});

test('new listings default to draft with no disclosed salary or required skills', async () => {
  const job = create({});
  await job.validate();
  assert.equal(job.status, 'draft');
  assert.equal(job.salary, undefined);
  assert.equal(job.minimumExperienceMonths, null);
  assert.equal(job.requirements.length, 0);
  assert.equal(job.formalRequirements.length, 0);
  for (const key of Object.keys(base)) await invalid({ [key]: ' ' });
  await invalid({ applicationUrl: 'http://example.org' });
  await invalid({ workMode: 'unknown' });
  await invalid({ status: 'hidden' });
});

test('published jobs require a publication date and a later expiry if provided', async () => {
  await invalid({ status: 'published' });
  const publishedAt = '2026-12-03';
  for (const expiresAt of ['2026-12-02', publishedAt]) await invalid({ publishedAt, expiresAt });
  await create({ status: 'published', publishedAt, expiresAt: '2026-12-04' }).validate();
});

test('live filter preserves other search criteria and excludes expired or future listings', () => {
  const now = new Date('2026-12-15');
  assert.deepEqual(Job.find({ location: 'Dubai' }).live(now).getFilter(), {
    location: 'Dubai',
    $and: [{ status: 'published', publishedAt: { $lte: now },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }]
  });
});

test('fixed pay is valid and salary comparisons preserve decimal precision', async () => {
  const job = create({ salary: pay });
  await job.validate();
  assert.equal(job.salary.currency, 'AED');
  assert.equal(job.salary.minimum.toString(), '12.50');
  for (const change of [
    { minimum: '-1' }, { maximum: '12.499999999999999999' }, { minimum: 'NaN' },
    { maximum: 'Infinity' }, { maximum: undefined }, { period: 'week' }, { currency: '12D' }
  ]) await invalid({ salary: { ...pay, ...change } });
  await invalid({ salary: null });
});

test('preferred skills support presence-only matching and skill IDs cannot repeat', async () => {
  const preferred = { skillId: requirement.skillId, isMandatory: false };
  const job = create({ requirements: [preferred] });
  await job.validate();
  assert.equal(job.requirements[0].minimumLevel, null);
  assert.equal(job.requirements[0].isMandatory, false);
  for (const requirements of [requirement, [null], [requirement, preferred],
    [{ skillId: requirement.skillId }], [{ ...preferred, skillId: 'HTML' }]]) {
    await invalid({ requirements });
  }
  for (const minimumLevel of [0, 4, 1.5]) await invalid({ requirements: [{ ...preferred, minimumLevel }] });
});

test('experience and formal requirements are validated independently of skills', async () => {
  const cert = { kind: 'certification', title: 'Web Foundations', isMandatory: true };
  const job = create({ minimumExperienceMonths: 0, formalRequirements: [cert] });
  await job.validate();
  assert.equal(job.minimumExperienceMonths, 0);
  for (const minimumExperienceMonths of [-1, 0.5]) await invalid({ minimumExperienceMonths });
  for (const formalRequirements of [cert, [null], [{ ...cert, kind: 'skill' }],
    [{ ...cert, title: ' ' }], [{ ...cert, isMandatory: undefined }]]) await invalid({ formalRequirements });
});

test('save checks the entire skill list before writing using mocked collections', async t => {
  const count = t.mock.method(Skill.collection, 'countDocuments', async filter =>
    filter._id.$in.filter(id => id.equals(requirement.skillId)).length);
  const write = t.mock.method(Job.collection, 'insertOne', async () => ({ acknowledged: true }));
  await assert.rejects(new Job(rows[0]).save(), /unknown skill/);
  assert.equal(write.mock.callCount(), 0);
  await create({ requirements: [requirement] }).save();
  assert.equal(count.mock.callCount(), 2);
  assert.equal(write.mock.callCount(), 1);
});
