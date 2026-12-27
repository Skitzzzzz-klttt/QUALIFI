import { once } from 'node:events';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.mjs';
import { prepareDevelopment, developmentDatabase, prepareTeam } from './seeds/development.mjs';
import { teamConfig, teamOptions } from './team.mjs';
import { access } from 'node:fs/promises';
import { retryConnection } from './dev/connection-retry.mjs';
import { appendFileSync } from 'node:fs';

const probe = process.argv.includes('--restart-probe') && Boolean(process.send);
const prepare = process.argv.includes('--init-dev');
const hosted = process.argv.includes('--team');
const port = probe ? 0 : Number(process.env.PORT ?? 3000);
const host = hosted ? '0.0.0.0' : '127.0.0.1';
const uri = process.env.MONGODB_URI;
function report(message) {
  console.log(message);
  if (prepare && process.env.QUALIFI_ATLAS_STATUS) appendFileSync(process.env.QUALIFI_ATLAS_STATUS, message + '\n');
}

async function start() {
  const frontendDirectory = fileURLToPath(new URL('../client/dist-app/', import.meta.url));
  if (hosted && (prepare || probe)) throw new Error('Incompatible startup modes');
  let config;
  if (hosted) {
    try {
      config = teamConfig(process.env);
      await access(join(frontendDirectory,'index.html'));
    } catch (error) {
      console.error(error.code === 'ENOENT' ? 'Build the frontend before hosting.' : error.message);
      process.exitCode = 1;
      return;
    }
  }
  if (!Number.isInteger(port) || (!probe && port < 1) || port > 65535) {
    throw new RangeError('Invalid port');
  }
  if ((prepare || probe) && !uri) throw new Error('Database required');
  if (uri) {
    // Connecting to the sample database must not change collections or indexes.
    const connect = () => mongoose.connect(uri, {
      autoIndex: false,
      autoCreate: false,
      ...(uri.startsWith('mongodb+srv://') && { family: 4, maxConnecting: 1, maxPoolSize: hosted ? 8 : 1 }),
      connectTimeoutMS: 7000,
      serverSelectionTimeoutMS: 20000
    });
    if (prepare || hosted) await retryConnection(connect, report, undefined, 8);
    else await connect();
    if ((probe || prepare) && mongoose.connection.name !== developmentDatabase) {
      console.error('Development mode requires qualifi_dev. No changes made.');
      throw new Error('Wrong database');
    }
    if (prepare) {
      const added = await retryConnection(prepareDevelopment, report);
      report('qualifi_dev ready. New catalogue records ' + JSON.stringify(added));
    }
    if (hosted) await retryConnection(prepareTeam, report);
  } else {
    console.warn('MONGODB_URI is unset. Only the health check is available.');
  }

  const readOnly = mongoose.connection.name === 'qualifi_sample';
  const app = createApp({
    readOnly,
    cookieName: mongoose.connection.name === developmentDatabase ? 'qualifi.dev' : undefined,
    frontendDirectory: readOnly || probe ? undefined : frontendDirectory,
    clientOrigin: process.env.CLIENT_ORIGIN, apiOrigin: 'http://' + host + ':' + port,
    documentDirectory: probe ? process.env.QUALIFI_PROBE_DIRECTORY : join(process.env.LOCALAPPDATA || homedir(), '.qualifi', 'private'),
    ...(hosted ? await teamOptions(config) : {})
  });
  const server = app.listen(port, host);
  await once(server, 'listening');
  if (probe) {
    process.once('disconnect', shutdown);
    process.send({ port: server.address().port });
  } else {
    console.log('Qualifi listening at ' + (hosted ? config.origin : 'http://' + host + ':' + port + (readOnly ? '/api/health (read-only)' : '/')));
    console.log('Press Ctrl+C to stop.');
  }

  async function shutdown() {
    const timeout = setTimeout(() => server.closeAllConnections(), 5000);
    timeout.unref();
    try {
      await new Promise(resolve => server.close(resolve));
      await mongoose.disconnect();
    } finally {
      clearTimeout(timeout);
    }
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  await start();
} catch (error) {
  if (prepare) report('Startup failed. ' + error.name + ' ' + (Number.isInteger(error.code) ? error.code : ''));
  if (error.code === 'EADDRINUSE') console.error('Port ' + port + ' is already in use.');
  else if (error instanceof RangeError) console.error('PORT must be an integer from 1 to 65535.');
  else if (error.code === 8000 || error.code === 18) console.error('Atlas login failed. Check the database user and password.');
  else if (error.code === 13) console.error('Atlas access denied. Grant readWrite on ' + (hosted ? 'qualifi_team' : 'qualifi_dev') + '.');
  else if ([85, 86, 11000].includes(error.code)) console.error('Database setup stopped. Check for conflicting indexes or duplicate records.');
  else console.error('Could not start Qualifi. Check the MongoDB URI and network access.', error.name);
  await mongoose.disconnect();
  process.exitCode = 1;
}
