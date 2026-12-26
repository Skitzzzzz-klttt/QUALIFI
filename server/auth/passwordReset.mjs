import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';

const lifetime = 10 * 60 * 1000;
const cooldown = 60 * 1000;

// Store only keyed digests. A database leak alone cannot reveal the short codes.
function digest(secret, value) {
  return createHmac('sha256', secret).update(value).digest('hex');
}

function equalDigest(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== 64 || b.length !== 64) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function mongoResetStore() {
  let indexed;
  async function collection() {
    const rows = mongoose.connection.db.collection('passwordResetChallenges');
    // Expiry is also checked on every request, since TTL deletion is asynchronous.
    indexed ??= rows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(error => {
      indexed = undefined;
      throw error;
    });
    await indexed;
    return rows;
  }
  return {
    async issue(key, codeHash, now) {
      const rows = await collection();
      try {
        await rows.updateOne(
          { _id: key, nextAllowed: { $lte: now } },
          [{ $set: {
            codeHash,
            // Resending must not replenish the five guesses in this window.
            attempts: { $cond: [{ $gt: ['$expiresAt', now] }, '$attempts', 0] },
            expiresAt: { $cond: [{ $gt: ['$expiresAt', now] }, '$expiresAt', new Date(+now + lifetime)] },
            nextAllowed: new Date(+now + cooldown)
          } }],
          { upsert: true }
        );
        return true;
      } catch (error) {
        // A concurrent request or an active cooldown prevents an upsert.
        if (error.code === 11000) return false;
        throw error;
      }
    },
    async attempt(key, now) {
      const rows = await collection();
      return rows.findOneAndUpdate(
        { _id: key, expiresAt: { $gt: now }, attempts: { $lt: 5 } },
        { $inc: { attempts: 1 } }, { returnDocument: 'after' }
      );
    },
    async consume(key, codeHash, now) {
      const rows = await collection();
      const result = await rows.deleteOne({ _id: key, codeHash, expiresAt: { $gt: now } });
      return result.deletedCount === 1;
    }
  };
}

async function sendWithResend(email, code, env) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.RESET_EMAIL_FROM, to: [email], subject: 'Your QUALIFI password reset code',
      text: 'Your password reset code is ' + code + '. It expires within 10 minutes. If you did not request it, ignore this email.'
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Email delivery failed');
}

export function passwordResetService({ env = process.env, store = mongoResetStore(), sendEmail } = {}) {
  const secret = env.PASSWORD_RESET_SECRET;
  const enabled = Boolean(secret && secret.length >= 32 &&
    (sendEmail || (env.RESEND_API_KEY && env.RESET_EMAIL_FROM)));
  const send = sendEmail ?? ((email, code) => sendWithResend(email, code, env));
  const keyFor = email => digest(secret, 'email:' + email);
  const hashFor = (key, code) => digest(secret, 'code:' + key + ':' + code);
  return {
    enabled,
    async issue(email, accounts) {
      const key = keyFor(email);
      const code = String(randomInt(0, 1000000)).padStart(6, '0');
      if (!await store.issue(key, hashFor(key, code), new Date())) return;
      // The HTTP response never reveals whether the account exists.
      const account = await accounts.findLogin(email);
      if (account) await send(email, code);
    },
    async verify(email, code) {
      const key = keyFor(email);
      const row = await store.attempt(key, new Date());
      if (!row || !equalDigest(row.codeHash, hashFor(key, code))) return false;
      return store.consume(key, row.codeHash, new Date());
    }
  };
}
