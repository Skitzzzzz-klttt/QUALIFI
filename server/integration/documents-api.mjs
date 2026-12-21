import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposable, readdir, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTracker } from './helpers/tracker.mjs';
import { samplePdf } from '../dev/sample-pdf.mjs';
import Document, { MAX_PDF_BYTES } from '../models/Document.mjs';

test('private PDF library with temporary files and MongoDB', async t => {
  const temp = await mkdtempDisposable(join(tmpdir(), 'qualifi-doc-test-'));
  t.after(() => temp.remove());
  const path = '/documents';
  const { request, register, base } = await startTracker(t, path, { documentDirectory: temp.path });
  const maya = await register('Maya');
  const sam = await register('Sam');
  const bytes = await samplePdf();
  const files = () => readdir(join(temp.path, 'documents'));
  const list = async (who, query = '') => (await request('GET', path + query, who.cookie)).data;
  const download = (who, url) => fetch(base + url + '/download', { headers: { cookie: who.cookie } });
  const form = (kind = 'resume', name = 'Maya CV.pdf', content = bytes, type = 'application/pdf') => {
    const data = new FormData();
    data.set('kind', kind);
    data.set('file', new Blob([content], { type }), name);
    return data;
  };
  async function upload(body, expected = 201, who = maya) {
    const res = await fetch(base + path, { method: 'POST', body, headers: { cookie: who.cookie } });
    const text = await res.text();
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(text, /storageKey|profileId|\.qualifi|qualifi-doc-test/);
    assert.equal(res.status, expected, text);
    return JSON.parse(text).document;
  }

  await t.test('reject malformed forms, unsafe names, false PDFs and unsupported categories', async () => {
    for (const key of ['storageKey', 'profileId', 'sizeBytes', 'kind', 'file']) {
      const extra = form();
      extra.append(key, 'forged');
      await upload(extra, 400);
    }
    await upload(new FormData(), 400);
    await upload(form('other'), 400);
    await upload(form('resume', '../bad.pdf'), 415);
    await upload(form('resume', 'bad.txt'), 415);
    await upload(form('resume', 'bad.pdf', bytes, 'text/plain'), 415);
    for (const content of ['', 'just text', '%PDF-1.7\nstartxref\n0\n%%EOF']) {
      await upload(form('resume', 'bad.pdf', content), 422);
    }
    await upload(form('resume', 'large.pdf', Buffer.alloc(MAX_PDF_BYTES + 1)), 413);
    await request('POST', path, maya.cookie, { kind: 'resume' }, 415);
    assert.equal(await Document.countDocuments(), 0);
    assert.deepEqual(await readdir(temp.path), []);
  });

  const first = await upload(form());
  const url = path + '/' + first._id;
  const metadata = await Document.forDownload(maya.id, first._id);
  const diskPath = join(temp.path, metadata.storageKey);
  await t.test('upload derives the size, owner and private random key and downloads exact bytes', async () => {
    assert.equal(first.sizeBytes, bytes.length);
    assert.equal(first.kind, 'resume');
    assert.equal(first.originalName, 'Maya CV.pdf');
    assert.match(metadata.storageKey, /^documents\/[0-9a-f-]+\.pdf$/);
    assert.deepEqual(await readFile(diskPath), bytes);
    assert.deepEqual((await request('GET', url, maya.cookie)).data.document, first);
    assert.deepEqual(await list(maya), { documents: [first], hasMore: false });
    const response = await download(maya, url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('content-disposition'), /^attachment; filename="Maya CV.pdf"/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    assert.equal((await fetch(new URL('/' + metadata.storageKey, base))).status, 404);
  });

  await t.test('a second applicant cannot read, change, download or remove the first file', async () => {
    assert.deepEqual((await list(sam)).documents, []);
    await request('GET', url, sam.cookie, undefined, 404);
    await request('PATCH', url, sam.cookie, { kind: 'portfolio' }, 404);
    await request('DELETE', url, sam.cookie, undefined, 404);
    assert.equal((await download(sam, url)).status, 404);
    const second = await upload(form(), 201, sam);
    assert.notEqual(second._id, first._id);
    await request('DELETE', path + '/' + second._id, sam.cookie, undefined, 204);
    assert.deepEqual(await readFile(diskPath), bytes);
  });

  await t.test('only name and kind are editable, files persist after signing back in', async () => {
    for (const body of [{}, { originalName: '../new.pdf' }, { originalName: ['test.pdf'] }, { kind: null },
      { storageKey: 'secret' }, { sizeBytes: 2 }, { profileId: sam.id }, { $set: { kind: 'resume' } }]) {
      await request('PATCH', url, maya.cookie, body, 400);
    }
    const change = { originalName: 'Résumé.pdf', kind: 'portfolio' };
    const updated = (await request('PATCH', url, maya.cookie, change)).data.document;
    assert.equal(updated.originalName, change.originalName);
    assert.equal(updated.kind, change.kind);
    await request('POST', '/auth/logout', maya.cookie, {}, 204);
    assert.equal((await download(maya, url)).status, 401);
    maya.cookie = (await request('POST', '/auth/login', null, maya.credentials)).cookie;
    assert.deepEqual((await list(maya)).documents, [updated]);
    assert.deepEqual(Buffer.from(await (await download(maya, url)).arrayBuffer()), bytes);
  });

  await t.test('filter, page and reject forged requests, accepting exactly 5 MiB', async () => {
    const start = bytes.indexOf(Buffer.from('startxref'));
    const padded = Buffer.concat([bytes.subarray(0, start), Buffer.alloc(MAX_PDF_BYTES - bytes.length, 32), bytes.subarray(start)]);
    const second = await upload(form('certificate', 'course.pdf', padded));
    assert.equal(second.sizeBytes, MAX_PDF_BYTES);
    assert.deepEqual(await list(maya, '?limit=1'), { documents: [second], hasMore: true });
    assert.deepEqual(await list(maya, '?limit=1&page=2'), await list(maya, '?kind=portfolio'));
    for (const query of ['?kind=unknown', '?kind=resume&kind=portfolio', '?limit=51', '?page=0', '?profileId=x', '/bad']) {
      await request('GET', path + query, maya.cookie, undefined, 400);
    }
    await unlink(join(temp.path, (await Document.forDownload(maya.id, second._id)).storageKey));
    const missing = path + '/' + second._id;
    assert.equal((await download(maya, missing)).status, 404);
    await request('DELETE', missing, maya.cookie, undefined, 204);
  });

  await t.test('a failed MongoDB insert cleans up the new file and preserves earlier uploads', async t => {
    t.mock.method(Document.collection, 'insertOne', async () => { throw new Error('failed'); });
    await upload(form(), 500);
    assert.equal((await files()).length, 1);
    assert.deepEqual(await readFile(diskPath), bytes);
  });
  await t.test('delete clears both bytes and metadata', async () => {
    await request('DELETE', url, maya.cookie, undefined, 204);
    await request('DELETE', url, maya.cookie, undefined, 404);
    assert.equal((await download(maya, url)).status, 404);
    assert.deepEqual(await files(), []);
    assert.equal(await Document.countDocuments(), 0);
  });
});
