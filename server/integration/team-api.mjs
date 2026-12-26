import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createApp } from '../app.mjs';
import { teamConfig, teamOptions } from '../team.mjs';
import { prepareTeam } from '../seeds/development.mjs';
import { samplePdf } from '../dev/sample-pdf.mjs';

const env = {
  RENDER_EXTERNAL_URL:'https://qualifi-test.example.org',
  TEAM_PASSWORD:randomUUID(), SESSION_SECRET:randomUUID(),
  MONGODB_URI:'mongodb+srv://example.org/qualifi_team?authSource=admin'
};

test('hosted settings fail closed on missing secrets, HTTP, unsafe TLS or a non-team database', () => {
  assert.equal(teamConfig(env).origin,env.RENDER_EXTERNAL_URL);
  for (const overrides of [
    {APP_ORIGIN:'http://example.org'}, {TEAM_PASSWORD:''}, {SESSION_SECRET:env.TEAM_PASSWORD},
    {MONGODB_URI:undefined}, {MONGODB_URI:env.MONGODB_URI + '&tls=false'},
    {MONGODB_URI:env.MONGODB_URI.replace('qualifi_team','qualifi_sample')},
    {MONGODB_URI:env.MONGODB_URI.replace('qualifi_team','qualifi_dev')}
  ]) assert.throws(() => teamConfig({...env,...overrides}));
});

test('team access, HTTPS login, session and private files across an Express restart', async t => {
  const mongo = await MongoMemoryServer.create({instance:{ip:'127.0.0.1'}});
  let server, base;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  }
  t.after(async () => {await stop(); await mongo.stop();});
  const config = teamConfig(env);
  async function start() {
    await mongoose.connect(mongo.getUri('qualifi_team'), {autoIndex:false,autoCreate:false});
    const added = await prepareTeam();
    server = createApp({
      requireEmailVerification: false, // Team-access tests use no external email provider.
      frontendDirectory:fileURLToPath(new URL('../../client/dist-app/',import.meta.url)),
      ...await teamOptions(config)
    }).listen(0,'127.0.0.1');
    await once(server,'listening');
    base = 'http://127.0.0.1:' + server.address().port;
    return added;
  }
  assert.deepEqual(await start(),{skills:8,jobs:5,courses:6});
  const headers = {
    'X-Forwarded-Proto':'https', Origin:config.origin,
    Authorization:'Basic ' + Buffer.from('qualifi:' + config.password).toString('base64')
  };
  async function request(path, expected, { method='GET', body, cookie, extra={} } = {}) {
    const json = body && !(body instanceof FormData);
    const response = await fetch(base + path,{method,
      headers:{ ...headers,...(cookie && {cookie}), ...(json && {'Content-Type':'application/json'}),...extra },
      body:json ? JSON.stringify(body) : body
    });
    assert.equal(response.status,expected,method + ' ' + path);
    return response;
  }
  assert.equal((await fetch(base + '/api/ready')).status,200);
  assert.equal((await fetch(base + '/')).status,403);
  for (const path of ['/','/api/jobs','/api/auth/me']) {
    await request(path,401,{extra:{ Authorization:'Basic wrong' }});
  }
  if (process.env.CHECK_TEAM_BUILD === '1') {
    const page = await (await request('/',200)).text();
    const entry = page.match(/src="([^"]+\.js)"/)[1];
    await request(entry,401,{extra:{Authorization:''}});
    await request(entry,200);
  }
  const jobs = await (await request('/api/jobs',200)).json();
  assert.equal(jobs.jobs.length,5);
  const method = 'POST';
  await request('/api/auth/register',403,{method,body:{},extra:{Origin:'https://elsewhere.example.org'}});
  async function applicant() {
    const body = {displayName:'Test applicant',email:randomUUID()+'@example.org',password:randomUUID()};
    await request('/api/auth/register',201,{method,body});
    const response = await request('/api/auth/login',200,{method,body});
    const cookie = response.headers.get('set-cookie');
    for (const part of ['HttpOnly','Secure','SameSite=Lax','Path=/api']) assert.ok(cookie.includes('; '+part));
    return cookie.split(';')[0];
  }
  const cookie = await applicant();
  const other = await applicant();
  const bytes = await samplePdf();
  const form = new FormData();
  form.set('kind','resume');
  form.set('file',new Blob([bytes],{type:'application/pdf'}),'test.pdf');
  const uploaded = await (await request('/api/documents',201,{method,body:form,cookie})).json();
  const path = '/api/documents/' + uploaded.document._id;
  await stop();
  assert.deepEqual(await start(),{skills:0,jobs:0,courses:0});
  await request('/api/auth/me',200,{cookie});
  await request(path+'/download',404,{cookie:other});
  const download = await request(path+'/download',200,{cookie});
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  await request(path,204,{cookie,method:'DELETE'});
  assert.equal(await mongoose.connection.db.collection('privatePdfFiles').countDocuments(),0);
  await request('/api/auth/logout',204,{method,cookie,body:{}});
  await request('/api/auth/me',401,{cookie});
});
