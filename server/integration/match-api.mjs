import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Job from '../models/Job.mjs';
import Profile from '../models/Profile.mjs';

test('authenticated job matches with a temporary MongoDB database', async t => {
  const { register, request } = await startTracker(t, '/jobs/');
  const maya = await register('Maya');
  const sam = await register('Sam');
  const { jobs } = (await request('GET', '/jobs')).data;
  const { skills } = (await request('GET', '/skills')).data;
  const id = title => jobs.find(job => job.title === title)._id;
  const skillId = name => skills.find(skill => skill.name === name)._id;
  const junior = id('Junior Frontend Developer');
  const url = jobId => '/jobs/' + jobId + '/match';
  const match = async (who, jobId = junior) => (await request('GET', url(jobId), who.cookie)).data.match;
  const add = (name, level) => request('POST', '/profile/skills', maya.cookie,
    { skillId: skillId(name), level }, 201);

  await t.test('session is required, the caller cannot select an owner or pass skill overrides', async () => {
    await request('GET', url(junior), null, undefined, 401);
    await request('GET', url('bad'), maya.cookie, undefined, 400);
    await request('GET', url(junior) + '?profileId=' + sam.id, maya.cookie, undefined, 400);
    await request('GET', url(junior) + '?level=3', maya.cookie, undefined, 400);
    assert.equal((await match(maya)).coverage.percent, 0);
  });

  await t.test('current skills and experience are matched without saving a score or returning private fields', async () => {
    await request('PATCH', '/profile', maya.cookie, { experienceMonths: 6,
      qualifications: [{ kind: 'degree', title: 'Private degree' }] });
    await add('HTML', 2);
    await add('CSS', 2);
    await add('JavaScript', 1);
    const before = await Profile.findById(maya.id).lean();
    const result = await match(maya);
    assert.equal(result.jobId, junior);
    assert.deepEqual(result.coverage, { met: 2, total: 3, percent: 67 });
    assert.deepEqual(result.required.map(r => r.status), ['met', 'met', 'below']);
    assert.equal(result.required[2].levelGap, 1);
    assert.equal(result.preferred[0].name, 'React');
    assert.equal(result.experience.gapMonths, 6);
    assert.doesNotMatch(JSON.stringify(result), /Private degree|displayName|portfolioUrl|Maya/);
    assert.deepEqual(await Profile.findById(maya.id).lean(), before);
    assert.equal((await match(sam)).coverage.percent, 0);
    assert.equal((await match(sam)).experience.status, 'unconfirmed');
  });

  await t.test('unknown, confirmed and missing are distinct after profile updates', async () => {
    const path = '/profile/skills/' + skillId('JavaScript');
    await request('PATCH', path, maya.cookie, { level: null });
    const unknown = await match(maya);
    assert.equal(unknown.required[2].status, 'unconfirmed');
    assert.equal(unknown.coverage.percent, 67);
    await request('PATCH', path, maya.cookie, { level: 2 });
    const improved = await match(maya);
    assert.equal(improved.coverage.percent, 100);
    assert.equal(improved.experience.gapMonths, 6);
    await add('React', 3);
    assert.equal((await match(maya)).coverage.percent, 100);
    const removed = await request('DELETE', path, maya.cookie);
    assert.ok(!removed.data.profile.skills.some(s => s.skillId === skillId('JavaScript')));
    assert.equal((await match(maya)).required[2].status, 'missing');
  });

  await t.test('formal qualifications and jobs with no required skills are returned separately', async () => {
    const trainee = await match(maya, id('Digital Studio Trainee'));
    assert.equal(trainee.coverage.percent, null);
    assert.equal(trainee.preferred[0].name, 'Figma');
    const ui = await match(maya, id('UI Engineer'));
    assert.equal(ui.formalRequirements[0].title, 'BSc Computing');
  });

  await t.test('missing, closed, future, expired and draft jobs are hidden, logout revokes access', async () => {
    const missing = await request('GET', url('ffffffffffffffffffffffff'), maya.cookie, undefined, 404);
    for (const changes of [{ status: 'closed' }, { status: 'draft' },
      { status: 'published', publishedAt: new Date(Date.now() + 60000) },
      { publishedAt: new Date(Date.now() - 60000), expiresAt: new Date(Date.now() - 1000) }]) {
      await Job.updateOne({ _id: junior }, changes);
      const result = await request('GET', url(junior), maya.cookie, undefined, 404);
      assert.deepEqual(result.data, missing.data);
    }
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await request('GET', url(junior), maya.cookie, undefined, 401);
  });
});
