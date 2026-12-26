import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

// Bound both active scrypt work and the queue to protect server memory.
export function createPasswordWorkLimiter(maxActive = 2, maxQueued = 8) {
  let active = 0;
  const waiting = [];
  return async function run(work) {
    if (active >= maxActive) {
      if (waiting.length >= maxQueued) {
        throw Object.assign(new Error('Password service is busy'), { code: 'PASSWORD_WORK_BUSY' });
      }
      await new Promise(resolve => waiting.push(resolve));
    } else {
      active++;
    }
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

const passwordWork = createPasswordWorkLimiter();

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await passwordWork(() => derive(password, salt, 64, options));
  return ['scrypt-v1', salt.toString('hex'), hash.toString('hex')].join(':');
}

export async function matchesPassword(password, stored) {
  // Spend the same hashing effort for an unknown account as a known one.
  const parts = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(stored ?? '');
  const salt = parts ? Buffer.from(parts[1], 'hex') : randomBytes(16);
  const candidate = await passwordWork(() => derive(password, salt, 64, options));
  return Boolean(parts) && timingSafeEqual(candidate, Buffer.from(parts[2], 'hex'));
}
