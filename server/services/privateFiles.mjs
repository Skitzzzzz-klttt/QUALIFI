import { mkdir, open, unlink, readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';

export function localFiles(root) {
  if (!root) return undefined;
  return {
    write: (key, bytes) => writePrivateFile(root, key, bytes),
    read: record => readPrivateFile(root, record),
    remove: key => removePrivateFile(root, key)
  };
}

// Only server-issued keys map to local files. Sample records have no PDF bytes.
function location(root, key) {
  if (!/^documents\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/.test(key)) return null;
  return join(root, key);
}

export async function writePrivateFile(root, key, bytes) {
  const path = location(root, key);
  if (!path) throw new Error('Invalid storage key');
  await mkdir(join(root, 'documents'), { recursive: true, mode: 0o700 });
  const file = await open(path, 'wx', 0o600);
  try {
    try { await file.writeFile(bytes); }
    finally { await file.close(); }
  } catch (error) {
    await unlink(path);
    throw error;
  }
}

export async function readPrivateFile(root, record) {
  const path = location(root, record.storageKey);
  if (!path) return null;
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.size !== record.sizeBytes) return null;
    return await readFile(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function removePrivateFile(root, key) {
  const path = location(root, key);
  if (!path) return;
  try { await unlink(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
