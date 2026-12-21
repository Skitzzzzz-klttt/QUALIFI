import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';

test('profile and skills over HTTP with a disposable MongoDB database', async t => {
  const closeDatabase = await openPracticeDatabase();
  const server = createApp().listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await closeDatabase();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(method, path, cookie, body, status = 200, headers = {}) {
    const res = await fetch(base + path, {
      method, body: JSON.stringify(body),
      headers: { ...(cookie && { cookie }), ...(body && { 'Content-Type': 'application/json' }), ...headers }
    });
    const text = await res.text();
    assert.doesNotMatch(text, /passwordHash|authSubject|authProvider|"email"/);
    if (status) assert.equal(res.status, status, method + ' ' + path + ' returned ' + res.status + ' ' + text);
    return { status: res.status, data: text && JSON.parse(text), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(name) {
    const user = { displayName: name, email: name + '@example.org', password: randomUUID() };
    await request('POST', '/auth/register', null, user, 201);
    const result = await request('POST', '/auth/login', null, user);
    return { user, cookie: result.cookie, id: result.data.profile.id };
  }
  const maya = await register('Maya');
  const sam = await register('Sam');
  const profile = async cookie => (await request('GET', '/profile', cookie)).data.profile;
  const catalogue = async query => (await request('GET', '/skills' + query)).data.skills;
  const skills = await catalogue('');
  const js = skills.find(s => s.name === 'JavaScript')._id;
  const path = '/profile/skills/' + js;

  await t.test('catalogue is public and searches names and aliases literally', async () => {
    assert.equal(skills.length, 8);
    assert.ok((await catalogue('?q=js')).some(s => s._id === js));
    assert.deepEqual(await catalogue('?q=.*'), []);
    assert.equal((await catalogue('?q=javascript'))[0]._id, js);
    await request('GET', '/skills?q=a&q=b', null, undefined, 400);
  });
  await t.test('private endpoints reject missing sessions and unexpected origins', async () => {
    for (const [method, endpoint, body] of [
      ['GET', '/profile'], ['PATCH', '/profile', {}], ['POST', '/profile/skills', {}],
      ['PATCH', path, {}], ['DELETE', path]
    ]) await request(method, endpoint, null, body, 401);
    const foreign = { Origin: 'https://example.org' };
    await request('PATCH', '/profile', maya.cookie, { location: 'Dubai' }, 403, foreign);
    await request('DELETE', path, maya.cookie, undefined, 403, foreign);
  });
  await t.test('edits persist, private fields stay hidden and a different owner cannot be selected', async () => {
    const fields = { displayName: 'Maya Chen', experienceMonths: 0, location: 'Dubai',
      careerGoal: 'Frontend Developer', portfolioUrl: 'https://example.org/maya',
      qualifications: [{ kind: 'degree', title: 'BSc Computing', awardedAt: '2026-06-01' }] };
    await request('PATCH', '/profile', maya.cookie, fields);
    await request('PATCH', '/profile', maya.cookie, { location: null, experienceMonths: null });
    const saved = await profile(maya.cookie);
    assert.equal(saved._id, maya.id);
    assert.equal(saved.careerGoal, fields.careerGoal);
    assert.equal(saved.qualifications[0].title, 'BSc Computing');
    assert.equal(saved.location, undefined);
    assert.equal(saved.experienceMonths, null);
    for (const invalid of [{}, { profileId: sam.id }, { email: 'fake@example.org' }, { skills: [] },
      { passwordHash: 'forged' }, { role: 'admin' }, { displayName: ' ' }, { location: {} },
      { experienceMonths: -1 }, { portfolioUrl: 'http://example.org' },
      { qualifications: [{ kind: 'degree', title: 'Degree', awardedAt: '2025-02-30' }] },
      { qualifications: [{ kind: 'certification', title: 'C', awardedAt: '2025-01-02', expiresAt: '2025-01-01' }] }
    ]) await request('PATCH', '/profile', maya.cookie, invalid, 400);
    assert.equal((await profile(sam.cookie)).displayName, 'Sam');
  });
  await t.test('concurrent adds of the same skill produce one entry and one conflict', async () => {
    const results = await Promise.all([1, 2].map(() =>
      request('POST', '/profile/skills', maya.cookie, { skillId: js, level: 1 }, null)));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.deepEqual((await profile(maya.cookie)).skills, [{ skillId: js, level: 1 }]);
  });
  await t.test('updates and removals apply only to the caller and preserve the shared skill', async () => {
    await request('PATCH', path, sam.cookie, { level: 3 }, 404);
    await request('DELETE', path, sam.cookie, undefined, 404);
    await request('POST', '/profile/skills', sam.cookie, { skillId: js }, 201);
    await request('PATCH', path, maya.cookie, { level: 2 });
    assert.equal((await profile(sam.cookie)).skills[0].level, null);
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    await request('GET', '/profile', maya.cookie, undefined, 401);
    const login = await request('POST', '/auth/login', null, maya.user);
    assert.equal((await profile(login.cookie)).skills[0].level, 2);
    await request('DELETE', path, login.cookie);
    assert.equal((await profile(login.cookie)).skills.length, 0);
    assert.equal((await profile(sam.cookie)).skills.length, 1);
    assert.equal((await catalogue('')).length, 8);
  });
  await t.test('invalid levels, unknown IDs and unexpected fields are rejected', async () => {
    for (const level of [0, 4, '2', true, 1.1, {}]) await request('PATCH', path, sam.cookie, { level }, 400);
    await request('PATCH', path, sam.cookie, { level: 1, profileId: maya.id }, 400);
    await request('DELETE', '/profile/skills/bad', sam.cookie, undefined, 400);
    await request('POST', '/profile/skills', sam.cookie, { skillId: 'ffffffffffffffffffffffff' }, 404);
    await request('POST', '/profile/skills', sam.cookie, { skillId: { $ne: null } }, 400);
  });
});
