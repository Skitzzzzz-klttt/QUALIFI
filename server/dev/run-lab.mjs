import { once } from 'node:events';
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from './temporary-database.mjs';

export async function runLab(name, port) {
  const origin = 'http://127.0.0.1:' + port;
  const courses = ['courses', 'learning', 'documents', 'notifications'].includes(name);
  const build = name === 'courses' ? 'dist' : 'dist-' + name;
  const directory = courses ? '../../client/' + build + '/' : './' + name + '-lab/';
  const lessonDirectory = fileURLToPath(new URL(directory, import.meta.url));
  if (courses) {
    const { samplePdf } = await import('./sample-pdf.mjs');
    await writeFile(join(lessonDirectory, 'sample-cv.pdf'), await samplePdf());
  }
  await using files = courses ? await mkdtempDisposable(join(tmpdir(), 'qualifi-lab-')) : null;
  const close = await openPracticeDatabase({
    withJobs: courses || ['jobs', 'saved', 'applications', 'match'].includes(name),
    withCourses: courses
  });
  const app = createApp({
    clientOrigin: origin, apiOrigin: origin, cookieName: 'qualifi.' + name + 'Lab',
    lessonDirectory, documentDirectory: files?.path
  });
  const server = app.listen(port, '127.0.0.1');
  try {
    await once(server, 'listening');
    console.log('Practice is ready at ' + origin + '/lesson/');
    console.log('Press Ctrl+C to stop and discard the practice data.');
    const stop = () => server.close();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    await once(server, 'close');
  } finally {
    await close();
  }
}
