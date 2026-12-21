import { fork } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import { developmentDatabase } from '../seeds/development.mjs';
import { samplePdf } from './sample-pdf.mjs';
import { retryConnection } from './connection-retry.mjs';

// Use two independent Node processes. Neither the session cookie nor a process cache
// can carry data across this boundary. Only the generated applicant is removed.
async function withServer(uri, directory, action) {
  const child = fork(new URL('../server.mjs', import.meta.url), ['--restart-probe','--init-dev'], {
    env: { ...process.env, MONGODB_URI: uri, QUALIFI_PROBE_DIRECTORY: directory },
    execArgv: []
  });
  const exited = once(child, 'exit');
  try {
    const ready = await Promise.race([once(child, 'message'), exited.then(() => null)]);
    if (!ready?.[0]?.port) throw new Error('Development server did not start');
    const base = 'http://127.0.0.1:' + ready[0].port + '/api';
    let cookie;
    async function request(method, path, body, expected = 200) {
      const form = body instanceof FormData;
      const res = await fetch(base + path, {
        method, headers: { ...(cookie && { cookie }), ...(!form && body && { 'Content-Type': 'application/json' }) },
        body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(30000)
      });
      if (res.status !== expected) {
        const error = new Error('Unexpected HTTP status');
        error.check = method + ' ' + path.split('/')[1] + ' returned ' + res.status;
        throw error;
      }
      const session = res.headers.get('set-cookie');
      if (session) cookie = session.split(';')[0];
      if (path.endsWith('/download')) return Buffer.from(await res.arrayBuffer());
      return res.json();
    }
    await action(request);
  } finally {
    if (child.connected) child.disconnect();
    await exited;
  }
}

export async function verifyRestart(uri, report = console.log) {
  if (!uri) throw new Error('Database required');
  let client;
  const credentials = { email: 'restart-' + randomUUID() + '@example.org', password: randomUUID() };
  const pdf = await samplePdf();
  await using files = await mkdtempDisposable(join(tmpdir(), 'qualifi-restart-'));
  try {
    await retryConnection(async () => {
      await client?.close();
      client = new MongoClient(uri, { family: 4, maxPoolSize: 1, serverSelectionTimeoutMS: 12000 });
      if (client.db().databaseName !== developmentDatabase) throw new Error('Expected qualifi_dev');
      await client.connect();
    }, report, undefined, 8);
    const db = client.db();
    // Refuse to start the probe if this user cannot even read the target database.
    const profiles = db.collection('profiles');
    const identity = { authProvider: 'local', authSubject: credentials.email };
    assert.equal(await profiles.findOne(identity), null);
    let profileId, jobId, courseId, documentId, skillId, applicationId;
    try {
      report('Preparing qualifi_dev and testing writes in the first Express process.');
      await withServer(uri, files.path, async request => {
        const registration = await request('POST','/auth/register',{ ...credentials, displayName: 'Restart check' },201);
        profileId = registration.profile.id;
        await request('POST','/auth/login',credentials);
        await request('PATCH','/profile',{ location: 'Dubai' });
        const { skills } = await request('GET','/skills');
        skillId = skills[0]._id;
        await request('POST','/profile/skills',{skillId,level:2},201);
        const { jobs } = await request('GET','/jobs');
        jobId = jobs[0]._id;
        await request('POST','/saved-jobs',{jobId},201);
        const { application } = await request('POST','/applications',{jobId},201);
        applicationId = application._id;
        await request('PATCH','/applications/' + application._id,{status:'interview'});
        const course = await db.collection('courses').findOne({ isActive: true },{projection:{_id:1}});
        courseId = course._id.toString();
        await request('POST','/learning-progress',{courseId},201);
        await request('PATCH','/learning-progress/' + courseId,{status:'inProgress'});
        const body = new FormData();
        body.set('kind','resume');
        body.set('file',new Blob([pdf],{type:'application/pdf'}),'test.pdf');
        const { document } = await request('POST','/documents',body,201);
        documentId = document._id;
      });
      report('Restarting Express and signing back in to verify the stored records.');
      await withServer(uri, files.path, async request => {
        await request('GET','/auth/me',undefined,401);
        const login = await request('POST','/auth/login',credentials);
        assert.equal(login.profile.id,profileId);
        const { profile } = await request('GET','/profile');
        assert.equal(profile.location,'Dubai');
        assert.equal(profile.skills[0].skillId,skillId);
        assert.equal(profile.skills[0].level,2);
        assert.equal((await request('GET','/saved-jobs')).savedJobs[0].jobId,jobId);
        const { applications } = await request('GET','/applications');
        assert.equal(applications[0]._id,applicationId);
        assert.equal(applications[0].status,'interview');
        const { progress } = await request('GET','/learning-progress');
        assert.equal(progress[0].courseId,courseId);
        assert.equal(progress[0].status,'inProgress');
        const { notifications } = await request('GET','/notifications');
        assert.equal(notifications[0].type,'applicationUpdate');
        assert.equal(notifications[0].targetId,applicationId);
        assert.deepEqual(await request('GET','/documents/' + documentId + '/download'),pdf);
      });
    } finally {
      const created = await profiles.findOne(identity,{ projection: { _id: 1 } });
      if (created && String(created._id) === profileId) {
        for (const name of ['notifications','documents','learningProgress','applications','savedJobs']) {
          await db.collection(name).deleteMany({profileId:created._id});
        }
        const removal = await profiles.deleteOne({ _id:created._id, ...identity });
        assert.equal(removal.deletedCount,1);
      }
    }
    report('Restart verified. The temporary test applicant and related records were removed.');
  } finally {
    await client?.close();
  }
}

if (import.meta.main) {
  const report = message => {
    console.log(message);
    if (process.env.QUALIFI_ATLAS_STATUS) appendFileSync(process.env.QUALIFI_ATLAS_STATUS, message + '\n');
  };
  try {
    await verifyRestart(process.env.MONGODB_URI, report);
  } catch (error) {
    const reason = error.code === 13 ? 'Grant readWrite on qualifi_dev to the database user.' :
      [18,8000].includes(error.code) ? 'Check the Atlas database login and permissions.' :
      error.name === 'MongoServerSelectionError' || error.name === 'MongoNetworkError' ? 'Check Atlas network access and the current IP address.' :
      'Check database access, indexes and catalogue availability.';
    report('Restart verification failed. ' + error.name + ' ' + (error.check || error.code || '') + '. ' + reason);
    process.exitCode = 1;
  }
}
