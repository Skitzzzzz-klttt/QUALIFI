import { resolveSrv } from 'node:dns/promises';
import { connect } from 'node:tls';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { retryConnection } from './connection-retry.mjs';

// Test a verified, encrypted connection without sending database credentials.
function handshake({ name, port }) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host:name, port, servername:name, family:4 });
    socket.setTimeout(6000, () => socket.destroy(new Error('Timeout')));
    socket.once('error', reject);
    socket.once('secureConnect', () => { socket.end(); resolve(); });
  });
}

export async function checkAtlas(host, lookup = resolveSrv, check = handshake, attempts = 1) {
  const hosts = await lookup('_mongodb._tcp.' + host);
  for (let attempt = 1; ; attempt++) {
    try {
      return await Promise.any(hosts.map(check));
    } catch (error) {
      if (attempt >= attempts) throw error;
      await delay(1500);
    }
  }
}

if (import.meta.main) {
  try {
    await checkAtlas(process.argv[2], resolveSrv, handshake, 4);
    // A single healthy secondary is not enough for the app. Confirm primary selection
    // and an application connection, both with the driver's default TLS checks.
    await retryConnection(async () => {
      const database = process.argv[3] === 'qualifi_team' ? 'qualifi_team' : 'qualifi_dev';
      const client = new MongoClient('mongodb+srv://' + process.argv[2] + '/' + database, {
        family: 4, maxPoolSize: 1, serverSelectionTimeoutMS: 10000
      });
      try {
        await client.connect();
        await client.db().command({ping:1});
      } finally { await client.close(); }
    }, console.log, delay, 8);
    console.log('Atlas TLS and primary ping verified. Database login is next.');
  } catch (error) {
    console.error(error instanceof AggregateError || error.name.startsWith('Mongo')
      ? 'No secure Atlas connection. Check the cluster status and current IP in the Atlas project IP access list.'
      : 'Could not resolve the Atlas cluster. Check DNS and your network connection.');
    process.exitCode = 1;
  }
}
