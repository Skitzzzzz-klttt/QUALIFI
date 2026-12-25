import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { checkViewerAccess, createViewer } from '../dev/team-viewer.mjs';
import { database, directoryName, ensureDirectory, viewerSource } from '../dev/directory-view.mjs';
import { registrations } from '../dev/registrations.mjs';

test('each developer uses the limited view with no fallback to the owner collection', async t => {
  const username = 'qualifi_timothy_viewer';
  assert.equal(viewerSource(username),directoryName);
  assert.equal(viewerSource('qualifi_viewer'),'profiles');
  for (const invalid of [undefined, '', 'qualifi_render','qualifi_backend','../qualifi_viewer','viewer']) {
    assert.throws(() => viewerSource(invalid));
  }
  const root = { username:'fixture', password:randomUUID() };
  const mongo = await MongoMemoryServer.create({
    instance:{ip:'127.0.0.1'}, auth:{enable:true,customRootName:root.username,customRootPwd:root.password}
  });
  const owner = new MongoClient(mongo.getUri(),{auth:root,authSource:'admin'});
  const auth = {username,password:randomUUID()};
  const reader = new MongoClient(mongo.getUri(),{auth,authSource:database});
  t.after(async () => { await reader.close(); await owner.close(); await mongo.stop(); });
  const db = owner.db(database);
  const profiles = db.collection('profiles');
  await profiles.insertMany([
    {authProvider:'local',displayName:'Alice',email:'test@example.org',createdAt:new Date(),passwordHash:'hidden',privateField:true},
    {authProvider:'mock',displayName:'Sample'}
  ]);
  await assert.rejects(ensureDirectory(owner.db('other')),/Wrong database/);
  await assert.rejects(checkViewerAccess(db,username),/Missing or inaccessible/);
  await checkViewerAccess(db,'qualifi_viewer');
  assert.equal(await ensureDirectory(db),'created');
  assert.equal(await ensureDirectory(db),'verified');
  await db.command({createRole:'viewOnly',privileges:[{resource:{db:database,collection:directoryName},actions:['find']}],roles:[]});
  await db.command({createUser:username,pwd:auth.password,roles:['viewOnly']});
  const limited = reader.db(database);
  await checkViewerAccess(limited,username);
  const view = limited.collection(directoryName);
  const rows = await view.find().toArray();
  assert.equal(rows.length,1);
  assert.deepEqual(Object.keys(rows[0]).sort(),['createdAt','displayName','email']);
  await assert.rejects(limited.collection('profiles').findOne(),{code:13});
  await assert.rejects(view.insertOne({displayName:'forbidden'}),{code:13});
  await profiles.insertOne({authProvider:'local',displayName:'Ben',email:'ben@example.org',createdAt:new Date()});
  const data = await registrations(view,{q:'BEN'});
  assert.equal(data.counts.total,2);
  assert.equal(data.matched,1);
  assert.equal(data.accounts[0].displayName,'Ben');
  await db.collection(directoryName).drop();
  await db.createCollection(directoryName);
  await assert.rejects(ensureDirectory(db),/Unexpected directory/);
  await assert.rejects(checkViewerAccess(limited,username),/Missing or inaccessible/);
});

test('team viewer reads only registration fields with a valid local key', async t => {
  const mongo = await MongoMemoryServer.create({instance:{ip:'127.0.0.1'}});
  const client = new MongoClient(mongo.getUri(), { monitorCommands:true });
  const servers = [];
  t.after(async () => {
    for (const server of servers) await new Promise(resolve => server.close(resolve));
    await client.close();
    await mongo.stop();
  });
  const key = randomUUID();
  const db = client.db('qualifi_team');
  assert.throws(() => createViewer(client.db('qualifi_dev'), key, Date.now()));
  assert.throws(() => createViewer(db, '', Date.now()));
  await db.collection('profiles').insertMany([
    { displayName:'Test Person', authProvider:'local', createdAt:new Date(), email:'test@example.org',
      passwordHash:'private', authSubject:'private', skills:['private'] },
    { displayName:'Mock', authProvider:'mock', createdAt:new Date() }
  ]);
  const commands = [];
  client.on('commandStarted', event => commands.push([event.commandName,event.databaseName,event.command.aggregate]));
  const path = '/api/admin/accounts';
  function start(expiresAt) {
    const server = createViewer(db,key,expiresAt,'qualifi_viewer').listen(0,'127.0.0.1');
    servers.push(server);
    return once(server,'listening').then(() => server.address().port);
  }
  const port = await start(Date.now()+60000);
  const expired = await start(Date.now()-1);
  function get(route=path, headers={}, method='GET', target=port) {
    return new Promise((resolve,reject) => {
      request({hostname:'127.0.0.1', port:target, path:route, method,
        headers:{host:'127.0.0.1:4300',authorization:'Bearer '+key,...headers}}, async res => {
        let body = '';
        for await (const chunk of res) body += chunk;
        resolve({status:res.statusCode,headers:res.headers,body});
      }).on('error',reject).end();
    });
  }
  assert.equal((await get(path,{authorization:''})).status,401);
  assert.equal((await get(path,{authorization:'Bearer '+randomUUID()})).status,401);
  assert.equal((await get(path,{},'GET',expired)).status,401);
  assert.equal((await get(path,{origin:'http://127.0.0.1:4100'})).status,403);
  assert.equal((await get(path,{host:'untrusted.example'})).status,403);
  assert.equal((await get(path,{'sec-fetch-site':'cross-site'})).status,403);
  for (const method of ['POST','PATCH','PUT','DELETE']) assert.equal((await get(path,{},method)).status,405);
  for (const route of ['/api/documents','/api/auth/me','/api/profile','/api/jobs']) assert.equal((await get(route)).status,404);
  assert.equal((await get(path+'?collection=sessions')).status,400);
  assert.deepEqual(commands,[]);
  const response = await get(path+'?q=TEST');
  assert.equal(response.status,200);
  assert.equal(response.headers['cache-control'],'no-store');
  const data = JSON.parse(response.body);
  assert.deepEqual(data.counts,{total:1,week:1,day:1});
  assert.equal(data.matched,1);
  assert.deepEqual(Object.keys(data.accounts[0]).sort(),['createdAt','displayName','email']);
  assert.equal(data.accounts[0].email,'test@example.org');
  assert.deepEqual(commands,[['aggregate','qualifi_team','profiles']]);
});
