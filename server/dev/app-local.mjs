import { once } from 'node:events';
import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from './temporary-database.mjs';

// Run the same registration and session handlers as the regular server.
// Only the public catalogues are seeded. Atlas and existing lab sessions stay separate.
const port = 4100;
const origin = 'http://127.0.0.1:' + port;
await using files = await mkdtempDisposable(join(tmpdir(), 'qualifi-app-'));
const close = await openPracticeDatabase({ withJobs: true, withCourses: true });
try {
  const app = createApp({
    apiOrigin: origin, clientOrigin: origin, cookieName: 'qualifi.appLocal',
    frontendDirectory: fileURLToPath(new URL('../../client/dist-app/', import.meta.url)),
    documentDirectory: files.path
  });
  const server = app.listen(port, '127.0.0.1');
  await once(server, 'listening');
  console.log('Qualifi is ready at ' + origin + '/. Use fictional data. Ctrl+C discards this database and uploads.');
  process.once('SIGINT', () => server.close());
  process.once('SIGTERM', () => server.close());
  await once(server, 'close');
} finally {
  await close();
}
