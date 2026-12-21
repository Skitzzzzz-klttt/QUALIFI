import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../app.mjs';

async function listen(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return (path, init) => fetch(base + path, init);
}

test('health works without MongoDB while readiness and listings return 503', async t => {
  const request = await listen(t);
  const response = await request('/api/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { service: 'qualifi', status: 'ok' });
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  for (const path of ['/api/ready', '/api/jobs', '/api/jobs/300000000000000000000001', '/api/skills']) {
    assert.equal((await request(path)).status, 503);
  }
});

test('notification routes require a session and only accept same-origin or approved JSON writes', async t => {
  const request = await listen(t);
  const path = '/api/notifications';
  const one = path + '/900000000000000000000001';
  const headers = { 'Content-Type': 'application/json' };
  for (const [method, url] of [['GET', path], ['GET', one], ['POST', path + '/sync'],
    ['PATCH', path + '/read-all'], ['PATCH', one + '/read']]) {
    const body = method === 'GET' ? undefined : '{}';
    assert.equal((await request(url, { method, headers, body })).status, 401);
    if (body) {
      assert.equal((await request(url, { method, body })).status, 415);
      const foreign = { ...headers, Origin: 'https://example.org' };
      assert.equal((await request(url, { method, headers: foreign, body })).status, 403);
    }
  }
});

test('documents require a session before parsing uploads, with the same browser origin rules', async t => {
  const request = await listen(t);
  const path = '/api/documents';
  const one = path + '/800000000000000000000001';
  const body = new FormData();
  body.set('kind', 'resume');
  assert.equal((await request(path, { method: 'POST', body })).status, 401);
  assert.equal((await request(path, { method: 'POST', body, headers: { Origin: 'https://example.org' } })).status, 403);
  assert.equal((await request('/api/profile', { method: 'PATCH', body })).status, 415);
  for (const [method, url] of [['GET', path], ['GET', one], ['GET', one + '/download'], ['PATCH', one], ['DELETE', one]]) {
    assert.equal((await request(url, { method, headers: { 'Content-Type': 'application/json' } })).status, 401);
  }
});

test('learning progress requires a session, accepts JSON writes only and checks browser origins', async t => {
  const path = '/api/learning-progress';
  const one = path + '/400000000000000000000001';
  const request = await listen(t);
  const headers = { 'Content-Type': 'application/json' };
  for (const [method, url] of [['GET', path], ['GET', one], ['POST', path], ['PATCH', one]]) {
    const body = method === 'GET' ? undefined : '{}';
    assert.equal((await request(url, { method, headers, body })).status, 401);
    if (body) {
      assert.equal((await request(url, { method, body })).status, 415);
      const foreign = { ...headers, Origin: 'https://example.org' };
      assert.equal((await request(url, { method, headers: foreign, body })).status, 403);
    }
  }
});

test('private application routes require a session and reject unexpected browser origins', async t => {
  const request = await listen(t);
  const path = '/api/applications';
  const id = '600000000000000000000001';
  const headers = { 'Content-Type': 'application/json' };
  for (const [method, url] of [['GET', path], ['GET', path + '/' + id], ['POST', path], ['PATCH', path + '/' + id]]) {
    const body = method === 'GET' ? undefined : '{}';
    assert.equal((await request(url, { method, headers, body })).status, 401);
    if (body) {
      assert.equal((await request(url, { method, body })).status, 415);
      const foreign = { ...headers, Origin: 'https://example.org' };
      assert.equal((await request(url, { method, headers: foreign, body })).status, 403);
    }
  }
});

test('saving, listing and removing jobs require a session', async t => {
  const request = await listen(t);
  const path = '/api/saved-jobs';
  const jobId = '300000000000000000000001';
  const headers = { 'Content-Type': 'application/json' };
  const body = JSON.stringify({ jobId });
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, { method: 'POST', headers, body })).status, 401);
  assert.equal((await request(path, { method: 'POST', body })).status, 415);
  assert.equal((await request(path + '/' + jobId, { method: 'DELETE' })).status, 401);
  const foreign = { Origin: 'https://example.org' };
  assert.equal((await request(path + '/' + jobId, { method: 'DELETE', headers: foreign })).status, 403);
});

test('job filters reject malformed data before querying the database', async t => {
  const request = await listen(t);
  for (const suffix of ['/bad', '?q=a&q=b', '?q[$ne]=x', '?status=draft', '?workMode=other',
    '?page=0', '?limit=51', '?minSalary=500', '?currency=AED&period=week',
    '?minSalary=9&maxSalary=1&currency=AED&period=month', '?salary=undisclosed&currency=AED&period=month',
    '?minSalary=-1&currency=AED&period=month', '?maxSalary=NaN&currency=AED&period=month',
    '?q=' + 'a'.repeat(101)]) {
    const result = await request('/api/jobs' + suffix);
    assert.equal(result.status, 400, suffix);
    assert.ok((await result.json()).error);
  }
});

test('profile edits require JSON and a session even before connecting to MongoDB', async t => {
  const request = await listen(t);
  assert.equal((await request('/api/profile')).status, 401);
  const edit = { method: 'PATCH', body: JSON.stringify({ careerGoal: 'Developer' }) };
  assert.equal((await request('/api/profile', edit)).status, 415);
  const headers = { 'Content-Type': 'application/json' };
  assert.equal((await request('/api/profile', { ...edit, headers })).status, 401);
  assert.equal((await request('/api/profile/skills/123', { method: 'DELETE' })).status, 401);
});

test('healthy database and job listings return JSON including an empty list', async t => {
  const jobs = [];
  const request = await listen(t, { checkDatabase: async () => true, getJobs: async () => jobs });
  const ready = await request('/api/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { database: 'ready' });
  assert.deepEqual(await (await request('/api/jobs')).json(), { jobs: [] });
  jobs.push({ title: 'Junior Frontend Developer' });
  assert.deepEqual(await (await request('/api/jobs')).json(), { jobs });
});

test('failed database requests do not expose connection details', async t => {
  const fail = async () => { throw new Error('private database details'); };
  const request = await listen(t, { checkDatabase: fail, getJobs: fail });
  for (const [path, code] of [['/api/ready', 503], ['/api/jobs', 500]]) {
    const response = await request(path);
    assert.equal(response.status, code);
    assert.doesNotMatch(await response.text(), /private database details/);
  }
});

test('only the configured React origin receives the CORS header', async t => {
  const clientOrigin = 'http://localhost:5173';
  const request = await listen(t, { clientOrigin });
  for (const origin of [clientOrigin, 'https://example.org']) {
    const response = await request('/api/health', { headers: { Origin: origin } });
    assert.equal(response.headers.get('access-control-allow-origin'), origin === clientOrigin ? origin : null);
  }
});

test('unknown routes, malformed JSON and oversized bodies return JSON errors', async t => {
  const request = await listen(t);
  for (const [body, code] of [['{}', 404], ['{', 400], [JSON.stringify({ data: 'x'.repeat(110000) }), 413]]) {
    const response = await request('/api/jobs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body
    });
    assert.equal(response.status, code);
    assert.ok((await response.json()).error);
  }
});
