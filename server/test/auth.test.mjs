import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.mjs';
import { practiceAccounts } from '../auth/practiceAccounts.mjs';
import { mongoAccounts } from '../auth/accounts.mjs';
import Profile from '../models/Profile.mjs';

const maya = { displayName: 'Maya', email: 'maya@example.org', password: randomUUID() };
const sam = { displayName: 'Sam', email: 'sam@example.org', password: randomUUID() };

async function start(t) {
  const accounts = practiceAccounts();
  const server = createApp({ accounts }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(path, { body, cookie, headers } = {}) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }), ...headers },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    assert.doesNotMatch(text, /passwordHash|authSubject|authProvider|scrypt-v1/i);
    if (res.ok) assert.doesNotMatch(text, /password/i);
    const setCookie = res.headers.get('set-cookie');
    return { status: res.status, data: text && JSON.parse(text), setCookie, cookie: setCookie?.split(';')[0] };
  }
  return { request, accounts };
}

test('registration hashes passwords with separate salts and cannot set roles or session IDs', async t => {
  const { request, accounts } = await start(t);
  const first = await request('/auth/register', { body: { ...maya, email: ' MAYA@example.org ', role: 'admin', authProvider: 'mock' } });
  assert.equal(first.status, 201);
  assert.equal(first.setCookie, null);
  assert.equal((await request('/auth/register', { body: maya })).status, 409);
  await request('/auth/register', { body: { ...sam, password: maya.password } });
  const a = accounts.findLogin(maya.email);
  const b = accounts.findLogin(sam.email);
  assert.equal(a.authProvider, 'local');
  assert.equal(a.role, undefined);
  assert.notEqual(a.passwordHash, maya.password);
  assert.notEqual(a.passwordHash, b.passwordHash);
  assert.equal(a.toJSON().passwordHash, undefined);
  assert.equal(Profile.schema.path('passwordHash').options.select, false);
});

test('two accounts can read only their own profile and logout invalidates the original cookie', async t => {
  const { request } = await start(t);
  assert.equal((await request('/auth/me')).status, 401);
  for (const body of [maya, sam]) await request('/auth/register', { body });
  const a = await request('/auth/login', { body: maya });
  const b = await request('/auth/login', { body: sam });
  assert.equal(a.status, 200);
  assert.match(a.setCookie, /HttpOnly/);
  assert.match(a.setCookie, /SameSite=Lax/);
  assert.notEqual(a.cookie, b.cookie);
  const mine = '/profiles/' + a.data.profile.id;
  const theirs = '/profiles/' + b.data.profile.id;
  assert.equal((await request(mine)).status, 401);
  assert.equal((await request(mine, a)).data.profile.displayName, 'Maya');
  assert.equal((await request(theirs, a)).status, 403);
  assert.equal((await request(mine, b)).status, 403);
  assert.equal((await request('/auth/me?profileId=' + b.data.profile.id, a)).data.profile.displayName, 'Maya');
  assert.equal((await request('/auth/me', { cookie: a.cookie + 'x' })).status, 401);
  assert.equal((await request('/auth/logout', { cookie: a.cookie, body: {} })).status, 204);
  assert.equal((await request('/auth/me', a)).status, 401);
  assert.equal((await request(theirs, b)).status, 200);
});

test('wrong passwords and missing accounts produce identical login failures', async t => {
  const { request } = await start(t);
  await request('/auth/register', { body: maya });
  const wrong = await request('/auth/login', { body: { ...maya, password: randomUUID() } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.setCookie, null);
  assert.deepEqual(wrong, await request('/auth/login', { body: sam }));
});

test('invalid submissions, unexpected origins and excessive attempts are blocked', async t => {
  const { request } = await start(t);
  for (const fields of [{ password: 'short' }, { email: {} }, { displayName: ' ' }]) {
    assert.equal((await request('/auth/register', { body: { ...maya, ...fields } })).status, 400);
  }
  assert.equal((await request('/auth/login', { body: maya, headers: { Origin: 'https://example.org' } })).status, 403);
  assert.equal((await request('/auth/login', { body: maya, headers: { 'Content-Type': 'text/plain' } })).status, 415);
  for (let i = 0; i < 17; i++) assert.equal((await request('/auth/login', { body: {} })).status, 401);
  assert.equal((await request('/auth/login', { body: {} })).status, 429);
});

test('Mongo adapter requests the hash only for local login and creates the unique index before writing', async t => {
  const login = mongoAccounts.findLogin(maya.email);
  assert.deepEqual(login.getFilter(), { authProvider: 'local', authSubject: maya.email });
  assert.equal(login.projection()['+passwordHash'], 1);
  const index = t.mock.method(Profile.collection, 'createIndex', async () => 'identity');
  t.mock.method(Profile.collection, 'insertOne', async () => {
    assert.equal(index.mock.callCount(), 1);
    throw Object.assign(new Error('duplicate'), { code: 11000 });
  });
  const fields = { displayName: maya.displayName, email: maya.email, authProvider: 'local', authSubject: maya.email };
  await assert.rejects(new Profile(fields).validate(), /passwordHash/);
  assert.equal(await mongoAccounts.create({ ...fields, passwordHash: 'test-hash' }), null);
});
