import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../app.mjs';
import Profile from '../models/Profile.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';
import { createLocalAdmin } from '../dev/local-admin.mjs';

test('local registration directory is private, read-only and scoped to the current grant', async t => {
  const close = await openPracticeDatabase();
  const localAdmin = createLocalAdmin();
  const servers = [];
  t.after(async () => {
    for (const s of servers) await new Promise(resolve => s.close(resolve));
    await close();
  });
  async function start(options) {
    const server = createApp(options).listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port + '/api';
  }
  const base = await start({ localAdmin });
  const url = base + '/admin/accounts';
  const normal = await start({});
  assert.equal((await fetch(normal + '/admin/accounts')).status, 404);
  assert.equal((await fetch(url)).status, 401);
  async function signUp(displayName, email) {
    const body = JSON.stringify({ displayName, email, password:randomUUID(), role:'admin', isAdmin:true });
    const post = path => fetch(base + path, { method:'POST', headers:{'Content-Type':'application/json'}, body });
    const registration = await post('/auth/register');
    assert.equal(registration.status, 201);
    assert.ok(!(await registration.json()).profile.isAdmin);
    const login = await post('/auth/login');
    assert.equal(login.status, 200);
    return { cookie: login.headers.get('set-cookie').split(';')[0] };
  }
  const owner = await signUp('Owner', 'owner@example.org');
  const other = await signUp('Alex Parker', 'a+test@example.org');
  const me = async headers => (await (await fetch(base + '/auth/me', {headers})).json()).profile;
  const browse = async (query='', expected=200, headers=owner) => {
    const res = await fetch(url + query,{headers});
    assert.equal(res.status, expected);
    assert.equal(res.headers.get('cache-control'),'no-store');
    return res.json();
  };
  await browse('',403);
  assert.equal(await localAdmin.select('unknown@example.org'),false);
  assert.equal(await localAdmin.select('OWNER@example.org'),true);
  assert.equal((await me(owner)).isAdmin,true);
  assert.ok(!(await me(other)).isAdmin);
  await browse('?isAdmin=true',403,other);
  for (const method of ['POST','PATCH','DELETE']) {
    const res = await fetch(url,{method,headers:{...owner,'Content-Type':'application/json'},body:'{}'});
    assert.equal(res.status,404);
  }
  const now = Date.now();
  await Profile.collection.insertMany([2,9,15].map(days => ({
    displayName:'User '+days,email:days+'@example.org',authSubject:days+'@example.org',
    authProvider:days===15?'mock':'local',createdAt:new Date(now-days*86400000)
  })));
  const all = await browse();
  assert.deepEqual(all.counts,{total:4,week:3,day:2});
  assert.equal(all.matched,4);
  for (const row of all.accounts) assert.deepEqual(Object.keys(row).sort(),['createdAt','displayName','email']);
  const name = await browse('?q=pARk');
  assert.equal(name.matched,1);
  assert.equal(name.accounts[0].email,'a+test@example.org');
  assert.equal((await browse('?q=A%2Btest%40')).matched,1);
  assert.equal((await browse('?q=.*')).matched,0);
  assert.equal((await browse('?period=day')).matched,2);
  assert.equal((await browse('?period=week')).matched,3);
  assert.deepEqual(name.counts,all.counts);
  assert.equal((await browse('?limit=1&page=2&sort=oldest')).accounts[0].displayName,'User 2');
  assert.equal((await browse('?limit=1&page=4')).accounts[0].displayName,'User 9');
  for (const query of ['?q=a&q=b','?q[$ne]=x','?limit=99','?page=-1','?sort=other','?period=year','?q='+'x'.repeat(255)]) {
    await browse(query,400);
  }
  assert.equal(await localAdmin.select('a+test@example.org'),true);
  await browse('',403);
  await browse('',200,other);
  localAdmin.clear();
  await browse('',403,other);
  assert.equal(await Profile.countDocuments(),5);
});
