import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createPasswordWorkLimiter } from '../auth/password.mjs';
import { createApp } from '../app.mjs';
import { teamAccess } from '../team.mjs';

test('password work is bounded and queued work resumes after failure', async () => {
  const run = createPasswordWorkLimiter(1, 1);
  let release;
  const first = run(() => new Promise(resolve => { release = resolve; }));
  const second = run(async () => 'second');
  await assert.rejects(run(async () => 'third'), { code: 'PASSWORD_WORK_BUSY' });
  release('first');
  assert.equal(await first, 'first');
  assert.equal(await second, 'second');
  await assert.rejects(run(async () => { throw new Error('failed'); }), /failed/);
  assert.equal(await run(async () => 'recovered'), 'recovered');
});

test('team access limits failed credentials without counting successful requests', async t => {
  const password = 'fictional team access password';
  const app = createApp({ team: { authorize: teamAccess(password) } });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const authorization = 'Basic ' + Buffer.from('qualifi:' + password).toString('base64');
  async function request(auth) {
    return fetch(base + '/missing', { headers: {
      'X-Forwarded-Proto': 'https', ...(auth && { Authorization: auth })
    } });
  }
  // A downstream 404 still counts as successful team authentication.
  for (let i = 0; i < 31; i++) assert.equal((await request(authorization)).status, 404);
  for (let i = 0; i < 30; i++) assert.equal((await request()).status, 401);
  assert.equal((await request()).status, 429);
  assert.equal((await request(authorization)).status, 429);
});
