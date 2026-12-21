import test from 'node:test';
import assert from 'node:assert/strict';
import { startTracker } from './helpers/tracker.mjs';
import Job from '../models/Job.mjs';

test('signed-in dashboard listings share the job matcher and isolate applicant skills', async t => {
  const path = '/opportunities';
  const { request, register } = await startTracker(t,path);
  const maya = await register('Maya');
  const sam = await register('Sam');
  await request('GET',path,undefined,undefined,401);
  for (const query of ['?profileId=' + sam.id,'?page=0','?limit=51','?limit=1&limit=2']) {
    await request('GET',path + query,maya.cookie,undefined,400);
  }
  const list = async (owner,query='') => (await request('GET',path + query,owner.cookie)).data;
  const { skills } = (await request('GET','/skills')).data;
  for (const name of ['HTML','CSS']) {
    await request('POST','/profile/skills',maya.cookie,{skillId:skills.find(s => s.name === name)._id,level:2},201);
  }
  const first = await list(maya,'?limit=3');
  const second = await list(maya,'?limit=3&page=2');
  assert.equal(first.hasMore,true);
  assert.equal(second.hasMore,false);
  const jobs = [...first.jobs,...second.jobs];
  assert.equal(new Set(jobs.map(job => job._id)).size,5);
  for (const job of jobs) {
    const { match } = (await request('GET','/jobs/' + job._id + '/match',maya.cookie)).data;
    assert.deepEqual(job.match.coverage, match.coverage);
    assert.deepEqual(job.match.required, match.required);
  }
  const role = jobs.find(j => j.title === 'Web Content Assistant');
  assert.equal(role.match.coverage.percent,100);
  assert.equal((await list(sam)).jobs.find(j => j._id === role._id).match.coverage.percent,0);
  await Job.updateOne({_id:role._id},{status:'closed'});
  assert.equal((await list(maya)).jobs.length,4);
  await request('POST','/auth/logout',maya.cookie,{},204);
  await request('GET',path,maya.cookie,undefined,401);
});
