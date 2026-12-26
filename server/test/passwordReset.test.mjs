import test from 'node:test';
import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import { createApp } from '../app.mjs';
import { practiceAccounts } from '../auth/practiceAccounts.mjs';
import { passwordResetService } from '../auth/passwordReset.mjs';

// A deterministic in-memory store for tests only. Production uses MongoDB.
function testStore() {
  const rows = new Map();
  return {
    async issue(key, codeHash, now) {
      if (rows.get(key)?.nextAllowed > now) return false;
      rows.set(key, { codeHash, attempts: 0, nextAllowed: +now + 60000, expires: +now + 600000 });
      return true;
    },
    async attempt(key, now) {
      const row = rows.get(key);
      if (!row || row.expires <= now || row.attempts >= 5) return null;
      row.attempts++;
      return row;
    },
    async consume(key, codeHash, now) {
      const row = rows.get(key);
      return Boolean(row && row.expires > now && row.codeHash === codeHash && rows.delete(key));
    }
  };
}

async function start(t) {
  const mail = new EventEmitter();
  const passwordReset = passwordResetService({
    env: { PASSWORD_RESET_SECRET: 'test-only-secret-with-at-least-32-characters' },
    store: testStore(),
    sendEmail: async (email, code) => { mail.emit('code', { email, code }); }
  });
  const server = createApp({ accounts: practiceAccounts(), passwordReset, requireEmailVerification: false }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(path, body, cookie) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  return { request, mail };
}

test('email code changes the password once and invalidates existing sessions', async t => {
  const { request, mail } = await start(t);
  const email = 'maya@example.org';
  const oldPassword = 'a fictional old password';
  const password = 'a fictional new password';
  assert.equal((await request('/auth/register', { email, password: oldPassword, displayName: 'Maya' })).status, 201);
  const login = await request('/auth/login', { email, password: oldPassword });
  assert.equal(login.status, 200);
  const delivered = once(mail, 'code');
  const issued = await request('/auth/forgot-password', { email });
  assert.equal(issued.status, 202);
  const [{ code, email: recipient }] = await delivered;
  assert.equal(recipient, email);
  assert.match(code, /^\d{6}$/);
  assert.equal((await request('/auth/reset-password', { email, code, password })).status, 200);
  assert.equal((await request('/auth/reset-password', { email, code, password })).status, 400);
  assert.equal((await request('/auth/me', undefined, login.cookie)).status, 401);
  assert.equal((await request('/auth/login', { email, password: oldPassword })).status, 401);
  assert.equal((await request('/auth/login', { email, password })).status, 200);
});

test('unknown emails get the same response and five wrong codes exhaust the challenge', async t => {
  const { request, mail } = await start(t);
  const email = 'sam@example.org';
  await request('/auth/register', { email, password: 'a fictional old password', displayName: 'Sam' });
  const delivered = once(mail, 'code');
  const known = await request('/auth/forgot-password', { email });
  const [{ code }] = await delivered;
  const unknown = await request('/auth/forgot-password', { email: 'nobody@example.org' });
  assert.deepEqual(known.data, unknown.data);
  assert.equal(unknown.status, 202);
  const wrong = code === '000000' ? '111111' : '000000';
  const password = 'a fictional new password';
  for (let i = 0; i < 5; i++) {
    assert.equal((await request('/auth/reset-password', { email, code: wrong, password })).status, 400);
  }
  assert.equal((await request('/auth/reset-password', { email, code, password })).status, 400);
});
