import test from 'node:test';
import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';
import { passwordResetService } from '../auth/passwordReset.mjs';

test('password reset persists in MongoDB and revokes old sessions', async t => {
  const close = await openPracticeDatabase();
  const mail = new EventEmitter();
  const passwordReset = passwordResetService({
    env: { PASSWORD_RESET_SECRET: 'integration-test-only-secret-at-least-32-characters' },
    sendEmail: async (email, code) => { mail.emit('code', { email, code }); }
  });
  const server = createApp({ passwordReset, requireEmailVerification: false }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(path, body, cookie) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const email = 'reset-test@example.org';
  const oldPassword = 'fictional original password';
  const password = 'fictional replacement password';
  assert.equal((await request('/auth/register', { email, password: oldPassword, displayName: 'Test' })).status, 201);
  const login = await request('/auth/login', { email, password: oldPassword });
  const delivery = once(mail, 'code');
  assert.equal((await request('/auth/forgot-password', { email })).status, 202);
  const [{ code }] = await delivery;
  const challenges = mongoose.connection.db.collection('passwordResetChallenges');
  const row = await challenges.findOne({});
  assert.ok(row && row.codeHash !== code);
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await request('/auth/reset-password', { email, code: wrong, password })).status, 400);
  await challenges.updateOne({ _id: row._id }, { $set: { nextAllowed: new Date(0) } });
  const resend = once(mail, 'code');
  await request('/auth/forgot-password', { email });
  const [{ code: newCode }] = await resend;
  assert.equal((await challenges.findOne({ _id: row._id })).attempts, 1);
  assert.equal((await request('/auth/reset-password', { email, code: newCode, password })).status, 200);
  assert.equal(await challenges.countDocuments({}), 0);
  assert.equal((await request('/auth/me', null, login.cookie)).status, 401);
  assert.equal((await request('/auth/login', { email, password })).status, 200);
});
