import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from './temporary-database.mjs';
import { createLocalAdmin } from './local-admin.mjs';

// Run the same registration and session handlers as the regular server.
// Only the public catalogues are seeded. Atlas and existing lab sessions stay separate.
const port = 4100;
const origin = 'http://127.0.0.1:' + port;
await using files = await mkdtempDisposable(join(tmpdir(), 'qualifi-app-'));
const close = await openPracticeDatabase({ withJobs: true, withCourses: true });
try {
  const localAdmin = createLocalAdmin();
  const app = createApp({
    localAdmin,
    apiOrigin: origin, clientOrigin: origin, cookieName: 'qualifi.appLocal',
    frontendDirectory: fileURLToPath(new URL('../../client/dist-app/', import.meta.url)),
    documentDirectory: files.path
  });
  const server = app.listen(port, '127.0.0.1');
  await once(server, 'listening');
  console.log('Qualifi is ready at ' + origin + '/. Use fictional profile details. Ctrl+C discards this database and uploads.');
  console.log('For read-only admin access, register first, then type admin followed by your practice email here.');
  console.log('Type admin off to revoke access.');
  const terminal = createInterface({ input:process.stdin, output:process.stdout });
  // Process commands in order so an earlier lookup cannot undo a later revocation.
  let commands = Promise.resolve();
  terminal.on('line', line => { commands = commands.then(() => handleCommand(line)); });
  async function handleCommand(line) {
    const command = line.trim();
    if (command === 'admin off') {
      localAdmin.clear();
      console.log('Admin access revoked.');
    } else if (/^admin\s+\S+@\S+$/.test(command)) {
      try {
        const found = await localAdmin.select(command.slice(6));
        console.log(found ? 'Access granted. Sign in with that account or refresh ' + origin + '/#/admin'
          : 'No matching account. Register on this local server first.');
      } catch {
        console.error('Unable to check the practice account.');
      }
    } else if (command) console.log('Use admin name@example.org or admin off.');
  }
  terminal.once('SIGINT', () => server.close());
  process.once('SIGINT', () => server.close());
  process.once('SIGTERM', () => server.close());
  await once(server, 'close');
  terminal.close();
} finally {
  await close();
}
