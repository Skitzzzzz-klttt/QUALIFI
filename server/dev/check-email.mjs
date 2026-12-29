// Local test only. Use a disposable database and a random applicant for a single inbox.
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { writeFileSync } from 'node:fs';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';
import { passwordResetService } from '../auth/passwordReset.mjs';
import { accountMailer, validMailbox } from '../auth/accountMail.mjs';

const practice = process.argv.includes('--offline');
function progress(message) {
  if (!practice) writeFileSync(new URL('../gmail-check.log', import.meta.url), message + '\n');
  console.log(message);
}
const email = practice ? 'fixture@example.org' : process.env.QUALIFI_TEST_INBOX?.trim().toLowerCase();
const env = { PASSWORD_RESET_SECRET: randomBytes(32).toString('hex') };
// Keep credentials out of the disposable MongoDB child processes.
for (const key of ['EMAIL_PROVIDER','GMAIL_USER','GMAIL_APP_PASSWORD','GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN']) {
  env[key] = process.env[key];
  delete process.env[key];
}
for (const key of ['QUALIFI_TEST_INBOX','RESEND_API_KEY','MONGODB_URI','PASSWORD_RESET_SECRET']) delete process.env[key];
const inbox = new Map();
const mailer = practice ? undefined : accountMailer(env);
const sent = new Set();
const service = passwordResetService({
  env, sendEmail: async (to, code, purpose) => {
    if (to !== email) throw new Error();
    if (practice) inbox.set(purpose, code);
    else await mailer(to, code, purpose);
    sent.add(purpose);
  }
});
let pending;
const delivery = {
  ...service,
  async issue(to, accounts, purpose) {
    if (!pending || to !== email || purpose !== pending.purpose) return;
    const current = pending;
    pending = undefined;
    try {
      await service.issue(to, accounts, purpose);
      current.resolve();
    } catch (error) { current.reject(error); }
  }
};
async function readCode(purpose) {
  if (practice) return inbox.get(purpose);
  console.log(purpose === 'verify' ? 'STEP 1 of 2: Email verification' : 'STEP 2 of 2: Password reset');
  console.log('Type the latest six digits for this step and press Enter. Your typing stays hidden.');
  const input = createInterface({input:process.stdin,output:new Writable({write(_data,_enc,done){done();}}),
    terminal:true,historySize:0});
  try { return (await input.question('',{signal:AbortSignal.timeout(540000)})).trim(); }
  finally { input.close(); }
}
let close, server;
let phase = 'preparing the local test';
try {
  if (!service.enabled || !validMailbox(email)) throw new Error();
  close = await openPracticeDatabase();
  server = createApp({requireEmailVerification:true,passwordReset:delivery}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const root = 'http://127.0.0.1:' + server.address().port + '/api/auth/';
  async function post(route, body, status) {
    const response = await fetch(root+route, {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email,...body})});
    await response.arrayBuffer();
    if (response.status !== status) throw new Error();
    return response.headers.get('set-cookie')?.split(';')[0];
  }
  async function send(purpose, route, body, status) {
    phase = 'requesting the ' + purpose + ' email';
    const wait = Promise.withResolvers();
    pending = {purpose,...wait};
    const timer = setTimeout(() => wait.reject(new Error()), 50000);
    try { await Promise.all([post(route,body,status),wait.promise]); }
    finally { clearTimeout(timer); }
    if (!sent.delete(purpose)) throw new Error();
    const provider = practice ? 'Simulated inbox' : env.EMAIL_PROVIDER === 'gmail-api' ? 'Gmail API' : 'Gmail SMTP';
    progress(provider + ' accepted the ' + purpose + ' message.');
    if (!practice) console.log('Check your test inbox and Spam for the latest QUALIFI code.');
  }
  async function confirm(purpose,route,body) {
    phase = 'checking the ' + purpose + ' code';
    for (let i=0;i<3;) {
      const code = await readCode(purpose);
      if (!/^\d{6}$/.test(code)) {
        if (practice) throw new Error();
        console.log('Six digits needed. No attempt used.');
        continue;
      }
      i++;
      try { await post(route,{...body,code},200); return; }
      catch { if (practice) throw new Error(); }
      if (i<3) console.log('Code did not work. Check the newest message for this step.');
    }
    throw new Error();
  }
  const password = randomBytes(24).toString('hex');
  await send('verify','register',{displayName:'QUALIFI Test',password},201);
  await confirm('verify','verify-email',{});
  phase = 'signing in after verification';
  const cookie = await post('login',{password},200);
  if (!cookie) throw new Error();
  progress('PASS - Verified email and signed in.');
  await send('reset','forgot-password',{},202);
  const next = randomBytes(24).toString('hex');
  await confirm('reset','reset-password',{password:next});
  phase = 'checking password change and session revocation';
  if ((await fetch(root+'me',{headers:{cookie}})).status !== 401) throw new Error();
  await post('login',{password},401);
  await post('login',{password:next},200);
  progress('PASS - Password changed. Previous password and session were rejected.');
} catch (error) {
  const reason = error.code === 'EAUTH' ? ' Check your Google app password and sender.' :
    error.code === 'GMAIL_NO_MESSAGE_ID' ? ' Gmail returned no message ID. Check Sent before retrying.' :
    error.providerStatus ? ' Google HTTP ' + error.providerStatus + '.' :
    ['ETIMEDOUT','ECONNECTION','ESOCKET','EDNS'].includes(error.code) ? ' Check the SMTP connection.' : '';
  progress('Check failed while ' + phase + '.' + reason);
  process.exitCode = 1;
} finally {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  if (close) await close();
}
