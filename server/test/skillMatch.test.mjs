import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import { matchSkills } from '../services/skillMatch.mjs';

function samples(name) {
  return BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/' + name + '.json', import.meta.url), 'utf8'));
}
const [maya, sam, noor] = samples('profiles');
const [frontend, engineer, design, content, trainee] = samples('jobs');
const names = new Map(samples('skills').map(s => [String(s._id), s.name]));
for (const job of [frontend, engineer, design, content, trainee]) {
  for (const req of job.requirements) req.name = names.get(String(req.skillId));
}

test('Maya covers 2 of 3 mandatory skills with separate React and experience gaps', () => {
  const result = matchSkills(maya, frontend);
  assert.deepEqual(result.coverage, { met: 2, total: 3, percent: 67 });
  assert.deepEqual(result.required.map(r => [r.name, r.status, r.levelGap]), [
    ['HTML', 'met', null], ['CSS', 'met', null], ['JavaScript', 'below', 1]
  ]);
  assert.deepEqual(result.preferred.map(r => [r.name, r.status]), [['React', 'missing']]);
  assert.deepEqual(result.experience, { profileMonths: 6, minimumMonths: 12, status: 'below', gapMonths: 6 });
});

test('raising JavaScript reaches 100% without mutating inputs or changing experience', () => {
  const improved = { ...maya, skills: maya.skills.map(s => names.get(String(s.skillId)) === 'JavaScript'
    ? { ...s, level: 2 } : s) };
  const before = BSON.EJSON.stringify([improved, frontend]);
  const result = matchSkills(improved, frontend);
  assert.equal(result.coverage.percent, 100);
  assert.equal(result.experience.gapMonths, 6);
  assert.equal(BSON.EJSON.stringify([improved, frontend]), before);
  assert.equal(matchSkills(maya, frontend).coverage.percent, 67);
});

test('unknown skill levels are unconfirmed when a job gives a minimum', () => {
  const result = matchSkills(sam, engineer);
  assert.equal(result.coverage.percent, 67);
  assert.deepEqual(result.required.filter(s => s.status === 'unconfirmed').map(s => s.name), ['TypeScript']);
  assert.equal(result.experience.gapMonths, 0);
  assert.deepEqual(result.formalRequirements, [{ kind: 'degree', title: 'BSc Computing', isMandatory: false }]);
  assert.equal(matchSkills(noor, design).required.find(s => s.name === 'Accessibility').status, 'unconfirmed');
});

test('presence alone is sufficient only for a listed skill with no minimum', () => {
  const html = { skillId: content.requirements[0].skillId, level: null };
  const result = matchSkills({ skills: [html] }, content);
  assert.deepEqual(result.required.map(r => r.status), ['met', 'missing']);
  assert.equal(result.coverage.percent, 50);
  assert.equal(matchSkills({ skills: [] }, content).coverage.percent, 0);
  assert.equal(matchSkills(maya, content).coverage.percent, 100);
});

test('no mandatory skills yields null with or without preferred skills', () => {
  for (const requirements of [trainee.requirements, []]) {
    const match = matchSkills(noor, { ...trainee, requirements });
    assert.deepEqual(match.coverage, { met: 0, total: 0, percent: null });
    assert.equal(match.preferred.length, requirements.length);
    assert.equal(match.experience.status, 'unspecified');
  }
});

test('experience distinguishes zero, unknown and no minimum, with qualifications outside the score', () => {
  const role = { ...frontend, formalRequirements: [{ kind: 'degree', title: 'BSc', isMandatory: true }] };
  const result = matchSkills({ ...maya, experienceMonths: null }, role);
  assert.equal(result.experience.status, 'unconfirmed');
  assert.equal(result.experience.gapMonths, null);
  assert.equal(result.coverage.percent, 67);
  assert.equal(matchSkills({ ...maya, experienceMonths: 0 }, role).experience.gapMonths, 12);
  assert.equal(matchSkills(noor, content).experience.gapMonths, 0);
});

test('matching uses skill IDs across distinct object instances and rejects duplicate IDs', () => {
  const js = frontend.requirements[2];
  const skill = { skillId: String(js.skillId), level: 3 };
  assert.equal(matchSkills({ skills: [skill] }, frontend).required[2].status, 'met');
  assert.throws(() => matchSkills({ skills: [...maya.skills, skill] }, frontend), /Duplicate profile/);
  assert.throws(() => matchSkills(maya, { ...frontend, requirements: [js, js] }), /Duplicate job/);
});
