import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { practiceAccounts } from './auth/practiceAccounts.mjs';

// This entry point never opens a MongoDB connection, even when an Atlas URI exists.
const app = createApp({
  accounts: practiceAccounts(),
  apiOrigin: 'http://127.0.0.1:3100',
  clientOrigin: 'http://127.0.0.1:3100',
  cookieName: 'qualifi.lesson',
  lessonDirectory: fileURLToPath(new URL('./lesson/', import.meta.url))
});
app.listen(3100, '127.0.0.1', () => {
  console.log('Open http://127.0.0.1:3100/lesson/ for the Qualifi authentication walkthrough.');
});
