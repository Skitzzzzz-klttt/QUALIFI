import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createApp } from '../app.mjs';
import { verifyRestart } from '../dev/persistence-check.mjs';
import { prepareDevelopment } from '../seeds/development.mjs';

test('development setup and restart preserve data and protect assessment fixtures', async t => {
  const mongo = await MongoMemoryServer.create({ instance: { ip:'127.0.0.1' } });
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  const connect = name => mongoose.connect(mongo.getUri(name), {autoIndex:false,autoCreate:false});
  await connect('qualifi_sample');
  await assert.rejects(prepareDevelopment(), /Expected qualifi_dev/);
  await assert.rejects(verifyRestart(mongo.getUri('qualifi_sample')), /Expected qualifi_dev/);
  const server = createApp({readOnly:true}).listen(0, '127.0.0.1');
  await once(server,'listening');
  try {
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    assert.equal((await fetch(base + '/jobs')).status,200);
    for (const method of ['POST','PATCH','DELETE']) {
      assert.equal((await fetch(base + '/auth/register',{method})).status,403);
    }
    assert.deepEqual(await mongoose.connection.db.listCollections().toArray(),[]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
  }

  await connect('qualifi_dev');
  const db = mongoose.connection.db;
  const added = await prepareDevelopment();
  assert.equal(added.skills,8);
  assert.equal(added.jobs,5);
  assert.ok(added.courses > 0);
  assert.equal((await db.listCollections().toArray()).length,9);
  const roles = db.collection('jobs');
  const first = await roles.findOne({salary:{$exists:true}});
  assert.equal(first.salary.minimum._bsontype,'Decimal128');
  await roles.updateOne({_id:first._id},{$set:{title:'Team edit'}});
  const other = {authProvider:'mock',authSubject:'existing',displayName:'Existing applicant'};
  await db.collection('profiles').insertOne(other);
  assert.deepEqual(await prepareDevelopment(),{skills:0,jobs:0,courses:0});
  await verifyRestart(mongo.getUri('qualifi_dev'));
  assert.equal((await roles.findOne({_id:first._id})).title,'Team edit');
  assert.equal(await roles.countDocuments(),5);
  assert.equal(await db.collection('courses').countDocuments(),added.courses);
  assert.deepEqual(await db.collection('profiles').find().toArray(),[other]);
  for (const name of ['savedJobs','learningProgress','notifications','applications','documents']) {
    assert.equal(await db.collection(name).countDocuments(),0);
    assert.ok((await db.collection(name).indexes()).some(idx => idx.unique));
  }
});
