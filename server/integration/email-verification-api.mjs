import test from 'node:test';
import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';
import { passwordResetService } from '../auth/passwordReset.mjs';
import { mongoAccounts } from '../auth/accounts.mjs';
import { hashPassword } from '../auth/password.mjs';
import { createLocalAdmin } from '../dev/local-admin.mjs';

test('new accounts must verify their email before login', async t => {
  const close = await openPracticeDatabase();
  const mail = new EventEmitter();
  const passwordReset = passwordResetService({
    env: { PASSWORD_RESET_SECRET: 'test-only-secret-with-at-least-32-characters' },
    sendEmail: async (email, code, purpose) => { mail.emit('code', { email, code, purpose }); }
  });
  const localAdmin = createLocalAdmin();
  const server = createApp({ passwordReset, requireEmailVerification: true, localAdmin }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function post(path, body) {
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return { status: response.status, data: await response.json() };
  }
  const user = { email: 'verify-test@example.org', password: 'a fictional long password', displayName: 'Test' };
  const delivered = once(mail, 'code');
  const registered = await post('/auth/register', user);
  assert.equal(registered.status, 201);
  assert.equal(registered.data.verificationRequired, true);
  const [{ code, purpose, email }] = await delivered;
  assert.equal(purpose, 'verify');
  assert.equal(email, user.email);
  // A local directory grant never replaces proof of email ownership.
  assert.equal(await localAdmin.select(user.email), true);
  const blocked = await post('/auth/login', user);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'EMAIL_VERIFICATION_REQUIRED');
  // A registration code cannot reset a password.
  assert.equal((await post('/auth/reset-password', { email, code, password: user.password })).status, 400);
  assert.equal((await post('/auth/verify-email', { email, code })).status, 200);
  assert.equal((await post('/auth/verify-email', { email, code })).status, 400);
  const login = await post('/auth/login', user);
  assert.equal(login.status, 200);
  assert.equal(login.data.profile.isAdmin, true);

  // Older accounts keep their data and verify on their next login.
  const legacy = { email: 'legacy-test@example.org', password: 'another fictional long password' };
  await mongoAccounts.create({
    authProvider: 'local', authSubject: legacy.email, email: legacy.email,
    displayName: 'Legacy', passwordHash: await hashPassword(legacy.password)
  });
  const legacyDelivery = once(mail, 'code');
  assert.equal((await post('/auth/login', legacy)).status, 403);
  const [legacyMail] = await legacyDelivery;
  assert.equal(legacyMail.email, legacy.email);
  assert.equal((await post('/auth/verify-email', { email: legacy.email, code: legacyMail.code })).status, 200);
  const returning = await post('/auth/login', legacy);
  assert.equal(returning.status, 200);
  assert.equal(returning.data.profile.isAdmin, undefined);
});
