import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../app.mjs';
import { practiceAccounts } from '../auth/practiceAccounts.mjs';

test('a local verification override cannot disable the hosted team requirement', async t => {
  const origin = 'https://team.example.org';
  const server = createApp({
    accounts: practiceAccounts(), apiOrigin: origin, clientOrigin: origin,
    team: { authorize: (_req, _res, next) => next() },
    requireEmailVerification: false, passwordReset: { enabled: false }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email: 'test@example.org', displayName: 'Test', password: 'a fictional long password' })
  });
  assert.equal(response.status, 503);
});

test('required verification fails closed when email is not configured', async t => {
  const server = createApp({
    accounts: practiceAccounts(), requireEmailVerification: true, passwordReset: { enabled: false }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.org', displayName: 'Test', password: 'a fictional long password' })
  });
  assert.equal(response.status, 503);
});
