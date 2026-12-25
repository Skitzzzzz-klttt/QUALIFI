import { once } from 'node:events';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { MongoClient } from 'mongodb';
import { registrations } from './registrations.mjs';
import { retryConnection } from './connection-retry.mjs';
import { database, viewerSource } from './directory-view.mjs';

const host = '127.0.0.1';
const port = 4300;
const origin = 'http://' + host + ':' + port;
const lifetime = 30 * 60 * 1000;

// This process has no applicant routers, Mongoose models, seeders or session store.
export function createViewer(db, key, expiresAt, username) {
  if (db.databaseName !== database || !key || !Number.isFinite(expiresAt)) throw new Error('Invalid viewer configuration.');
  const profiles = db.collection(viewerSource(username));
  const expected = Buffer.from('Bearer ' + key);
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy:{ directives:{
    'connect-src':["'self'"], 'frame-ancestors':["'none'"], 'upgrade-insecure-requests':null
  } } }));
  app.use((req,res,next) => {
    res.set('Cache-Control','no-store');
    if (req.get('host') !== host + ':' + port) return res.sendStatus(403);
    if (req.method !== 'GET') return res.sendStatus(405);
    next();
  });
  app.get('/api/admin/accounts', async (req,res) => {
    if ((req.get('origin') && req.get('origin') !== origin)
      || !['same-origin','none',undefined].includes(req.get('sec-fetch-site'))) return res.sendStatus(403);
    const supplied = Buffer.from(req.get('authorization') || '');
    if (Date.now() >= expiresAt || supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) {
      return res.status(401).json({ error:'Check the access key in PowerShell.' });
    }
    const data = await registrations(profiles, req.query);
    if (!data) return res.status(400).json({ error:'Invalid account filters.' });
    res.json(data);
  });
  app.use(express.static(fileURLToPath(new URL('../../client/dist-viewer/', import.meta.url)), { cacheControl:false }));
  app.use((_req,res) => res.sendStatus(404));
  app.use((_err,_req,res,_next) => res.status(503).json({ error:'Directory unavailable.' }));
  return app;
}

export async function checkViewerAccess(db,username) {
  if (db.databaseName !== database) throw new Error('Wrong database');
  const source = viewerSource(username);
  // Aggregating a missing collection can return an empty result. Fail closed instead.
  const resource = await db.listCollections({ name:source }, { nameOnly:true, authorizedCollections:true }).next();
  if (resource?.type !== (source === 'profiles' ? 'collection' : 'view')) {
    throw new Error('Missing or inaccessible registration source');
  }
  await registrations(db.collection(source), { limit:'1' });
}

async function start() {
  const username = process.argv[2];
  const source = viewerSource(username);
  // PowerShell pipes the masked input, keeping it out of command arguments and files.
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const password = Buffer.from(input.trim(),'base64').toString('utf8');
  if (!password) throw new Error('Missing credentials.');
  const client = new MongoClient('mongodb+srv://qualifi.if8vubc.mongodb.net/qualifi_team?authSource=admin', {
    auth:{ username, password }, tls:true, family:4, retryWrites:false,
    serverSelectionTimeoutMS:10000, maxPoolSize:2, appName:'QUALIFI local registration viewer'
  });
  try {
    const db = client.db(database);
    // Only advertise the viewer after Atlas permits the actual directory query.
    await retryConnection(async () => {
      await client.connect();
      await checkViewerAccess(db,username);
    });
    const key = randomBytes(16).toString('base64url');
    const server = createViewer(db,key,Date.now()+lifetime,username).listen(port,host);
    await once(server,'listening');
    console.log('Verified read access to ' + database + '.' + source + '. Open ' + origin);
    console.log('Local access key (private, valid for 30 minutes): ' + key);
    console.log('Keep this window open. Ctrl+C disconnects from Atlas.');
    const stop = () => server.close();
    const expiry = setTimeout(stop,lifetime);
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
    await once(server,'close');
    clearTimeout(expiry);
  } finally { await client.close(); }
}

if (import.meta.main) {
  start().catch(error => {
    if (error.code === 'EADDRINUSE') console.error('Port 4300 is busy. Close the earlier viewer before retrying.');
    else if (error.code === 13 || error.message === 'Missing or inaccessible registration source') {
      console.error('Ask the owner to verify the registration view and your individual read permission.');
    }
    else if ([18,8000].includes(error.code)) console.error('Check your Atlas reader username and password.');
    else console.error('Unable to read team registrations. Check your connection and Atlas IP access list.');
    process.exitCode = 1;
  });
}
