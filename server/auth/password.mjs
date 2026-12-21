import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64, options);
  return ['scrypt-v1', salt.toString('hex'), hash.toString('hex')].join(':');
}

export async function matchesPassword(password, stored) {
  // Spend the same hashing effort for an unknown account as a known one.
  const parts = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(stored ?? '');
  const salt = parts ? Buffer.from(parts[1], 'hex') : randomBytes(16);
  const candidate = await derive(password, salt, 64, options);
  return Boolean(parts) && timingSafeEqual(candidate, Buffer.from(parts[2], 'hex'));
}
