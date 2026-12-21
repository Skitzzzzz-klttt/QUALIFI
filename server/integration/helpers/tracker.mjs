import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../app.mjs';
import { openPracticeDatabase } from '../../dev/temporary-database.mjs';

export async function startTracker(t, path, { withCourses = false, documentDirectory } = {}) {
  const close = await openPracticeDatabase({ withJobs: true, withCourses });
  const server = createApp({ documentDirectory }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(method, url, cookie, body, expected = 200) {
    const res = await fetch(base + url, {
      method, headers: { ...(cookie && { cookie }), ...(body && { 'Content-Type': 'application/json' }) },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    if (url.startsWith(path)) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.doesNotMatch(text, /"profileId"|"passwordHash"|"email"|"authSubject"|"storageKey"/);
    }
    if (expected) assert.equal(res.status, expected, method + ' ' + url + ' ' + text);
    if (res.status === 204) assert.equal(text, '');
    return { status: res.status, data: text && JSON.parse(text), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(displayName) {
    const credentials = { email: displayName + '@example.org', password: randomUUID() };
    await request('POST', '/auth/register', null, { displayName, ...credentials }, 201);
    const login = await request('POST', '/auth/login', null, credentials);
    return { credentials, cookie: login.cookie, id: login.data.profile.id };
  }
  return { register, request, base };
}
