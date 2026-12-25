import { MongoClient } from 'mongodb';
import { database, ensureDirectory } from './directory-view.mjs';
import { retryConnection } from './connection-retry.mjs';

// Owner-only provisioning. Never import this command into the read-only viewer.
async function setup() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const password = Buffer.from(input.trim(),'base64').toString('utf8');
  if (!password) throw new Error('Password required');
  const client = new MongoClient('mongodb+srv://qualifi.if8vubc.mongodb.net/qualifi_team?authSource=admin', {
    auth:{ username:'qualifi_render', password }, tls:true, family:4, retryWrites:false,
    serverSelectionTimeoutMS:10000, maxPoolSize:1, appName:'QUALIFI view setup'
  });
  try {
    await retryConnection(() => client.connect());
    const outcome = await ensureDirectory(client.db(database));
    console.log('Directory view ' + outcome + ' and checked. Only displayName, email and createdAt are included.');
  } finally { await client.close(); }
}

setup().catch(error => {
  if ([18,8000].includes(error.code)) console.error('Check the qualifi_render database password.');
  else if (error.code === 13) console.error('The owner needs permission to create and inspect views in qualifi_team.');
  else if (error.message === 'Unexpected directory definition') console.error('A different object already exists. Nothing was replaced.');
  else console.error('Cannot verify the view. Check Atlas network access and that qualifi_team.profiles exists.');
  process.exitCode = 1;
});
