import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { teamConfig } from '../team.mjs';
import { passwordResetService } from '../auth/passwordReset.mjs';

const common = { PASSWORD_RESET_SECRET: randomUUID(), GMAIL_USER: 'sender@example.org' };
const smtp = { ...common, EMAIL_PROVIDER: 'gmail-smtp', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' };
const api = { ...common, EMAIL_PROVIDER: 'gmail-api', GOOGLE_CLIENT_ID: randomUUID(),
  GOOGLE_CLIENT_SECRET: randomUUID(), GOOGLE_REFRESH_TOKEN: randomUUID() };
const team = { TEAM_PASSWORD: randomUUID(), SESSION_SECRET: randomUUID(),
  RENDER_EXTERNAL_URL: 'https://example.org', MONGODB_URI: 'mongodb+srv://example.org/qualifi_team' };
const recipient = 'student@example.org';
const accounts = { findLogin: async () => ({}) };
const store = { issue: async () => true };

test('hosted Gmail uses HTTPS and rejects incomplete settings without switching to Resend', () => {
  assert.equal(teamConfig({...team,...api}).origin, team.RENDER_EXTERNAL_URL);
  assert.throws(() => teamConfig({...team,...smtp}), /gmail-api/);
  for (const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GMAIL_USER']) {
    assert.throws(() => teamConfig({...team,...api, [key]:' ', RESEND_API_KEY:randomUUID(),
      RESET_EMAIL_FROM:common.GMAIL_USER}), new RegExp(key));
  }
  assert.throws(() => passwordResetService({env:{...smtp,GMAIL_APP_PASSWORD:'invalid'}}), /GMAIL_APP_PASSWORD/);
  assert.throws(() => passwordResetService({env:{...api,EMAIL_PROVIDER:'unknown'}}), /EMAIL_PROVIDER/);
  assert.throws(() => passwordResetService({env:{...api,PASSWORD_RESET_SECRET:''}}), /PASSWORD_RESET_SECRET/);
});

function checkMail(raw, purpose) {
  assert.match(raw, /From: QUALIFI <sender@example\.org>/);
  assert.match(raw, /To: student@example\.org/);
  assert.match(raw, purpose === 'verify' ? /Subject: Verify your QUALIFI email/ : /Subject: Your QUALIFI password reset code/);
  assert.match(raw, /code is \d{6}/);
  for (const secret of [api.GOOGLE_REFRESH_TOKEN,api.GOOGLE_CLIENT_SECRET,'abcdefghijklmnop']) {
    assert.ok(!raw.includes(secret));
  }
}

test('Gmail SMTP creates TLS transport and sends a single addressed message for each purpose', async t => {
  const create = nodemailer.createTransport;
  const messages = [];
  t.mock.method(nodemailer, 'createTransport', options => {
    assert.equal(options.host,'smtp.gmail.com');
    assert.equal(options.port,465);
    assert.equal(options.secure,true);
    assert.deepEqual(options.auth, {user:common.GMAIL_USER,pass:'abcdefghijklmnop'});
    const stream = create({streamTransport:true,buffer:true});
    return {async sendMail(mail) { messages.push((await stream.sendMail(mail)).message.toString()); }};
  });
  const service = passwordResetService({env:smtp,store});
  assert.equal(service.enabled,true);
  for (const purpose of ['verify','reset']) {
    await service.issue(recipient,accounts,purpose);
    checkMail(messages.shift(),purpose);
  }
  await assert.rejects(service.issue('student@example.org,other@example.org',accounts));
  assert.equal(messages.length,0);
});

test('Gmail API sends Nodemailer MIME via HTTPS with a refreshed access token', async t => {
  const messages = [];
  t.mock.method(globalThis,'fetch', async (url, options) => {
    assert.equal(options.method,'POST');
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(options.body.get('refresh_token'),api.GOOGLE_REFRESH_TOKEN);
      assert.equal(options.body.get('grant_type'),'refresh_token');
      assert.equal(options.body.get('client_id'),api.GOOGLE_CLIENT_ID);
      assert.equal(options.body.get('client_secret'),api.GOOGLE_CLIENT_SECRET);
      return Response.json({access_token:'test-access', expires_in:3600});
    }
    assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    assert.equal(options.headers.Authorization,'Bearer test-access');
    const { raw } = JSON.parse(options.body);
    assert.match(raw,/^[A-Za-z0-9_-]+$/);
    messages.push(Buffer.from(raw,'base64url').toString());
    return Response.json({id:'fixture'});
  });
  const service = passwordResetService({env:api,store});
  assert.equal(service.enabled,true);
  for (const purpose of ['verify','reset']) {
    await service.issue(recipient,accounts,purpose);
    checkMail(messages.shift(),purpose);
  }
});

test('a successful HTTP response without a Gmail message ID does not confirm sending', async t => {
  t.mock.method(globalThis,'fetch',async url => url === 'https://oauth2.googleapis.com/token'
    ? Response.json({access_token:'fixture', expires_in:3600})
    : Response.json({threadId:'not-a-message-id'}));
  const service = passwordResetService({env:api,store});
  await assert.rejects(service.issue(recipient,accounts,'verify'), {code:'GMAIL_NO_MESSAGE_ID'});
});

test('Google authorization failure stops delivery without revealing the response body', async t => {
  const calls = t.mock.method(globalThis,'fetch',async () => new Response('private details',{status:400}));
  const service = passwordResetService({env:api,store});
  await assert.rejects(service.issue(recipient,accounts),
    error => error.providerStatus === 400 && !error.message.includes('private details'));
  assert.equal(calls.mock.callCount(),1);
  assert.equal(calls.mock.calls[0].arguments[0],'https://oauth2.googleapis.com/token');
});

test('existing Resend installations keep their original sender and purpose without a selector', async t => {
  const env = { PASSWORD_RESET_SECRET:randomUUID(), RESEND_API_KEY:randomUUID(), RESET_EMAIL_FROM:'QUALIFI <demo@example.org>' };
  const calls = t.mock.method(globalThis,'fetch',async () => Response.json({id:'fixture'}));
  await passwordResetService({env,store}).issue(recipient, accounts, 'verify');
  const [url,options] = calls.mock.calls[0].arguments;
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.headers.Authorization,'Bearer ' + env.RESEND_API_KEY);
  const payload = JSON.parse(options.body);
  assert.equal(payload.from,env.RESET_EMAIL_FROM);
  assert.deepEqual(payload.to,[recipient]);
  assert.match(payload.subject,/Verify/);
});

test('a first Google API refusal invalidates the cached token for the next request', async t => {
  let renewals = 0;
  t.mock.method(globalThis,'fetch',async url => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({access_token:'fixture' + ++renewals, expires_in:3600});
    }
    return renewals === 1 ? new Response(null,{status:401}) : Response.json({id:'fixture'});
  });
  const service = passwordResetService({env:api,store});
  await assert.rejects(service.issue(recipient,accounts),{providerStatus:401});
  await service.issue(recipient,accounts);
  assert.equal(renewals,2);
});
