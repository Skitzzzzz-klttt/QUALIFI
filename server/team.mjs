import { createHash, timingSafeEqual } from 'node:crypto';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { teamDatabase } from './seeds/development.mjs';
import { mailSettings } from './auth/accountMail.mjs';

const digest = value => createHash('sha256').update(value).digest();

export function teamConfig(env) {
  const origin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL;
  const access = env.SITE_ACCESS ?? 'team';
  if (!['team','public'].includes(access)) throw new Error('Set SITE_ACCESS to team or public.');
  const password = env.TEAM_PASSWORD;
  const secret = env.SESSION_SECRET;
  if (!URL.canParse(origin) || new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin) {
    throw new Error('Set a plain HTTPS app origin without a trailing slash.');
  }
  if (access === 'team' && (!password || password.length < 24)) {
    throw new Error('Set TEAM_PASSWORD for the private preview.');
  }
  if (!secret || secret.length < 32 || secret === password) {
    throw new Error('Set a distinct SESSION_SECRET of at least 32 characters.');
  }
  // Check before opening Atlas or advertising readiness. Hosted logins always need email.
  const resetSecret = env.PASSWORD_RESET_SECRET?.trim();
  if (!resetSecret || resetSecret.length < 32 || resetSecret === secret || resetSecret === password) {
    throw new Error('Set a distinct PASSWORD_RESET_SECRET of at least 32 characters.');
  }
  mailSettings(env, { hosted:true });
  if (!env.MONGODB_URI?.startsWith('mongodb+srv://')) throw new Error('Set an Atlas SRV URI for qualifi_team.');
  // Never include the URI or its password in configuration errors.
  let uri;
  try { uri = new URL(env.MONGODB_URI); } catch { throw new Error('Invalid Atlas URI.'); }
  if (uri.pathname !== '/' + teamDatabase ||
      [...uri.searchParams.keys()].some(key => /^(tls|ssl|dbName)/i.test(key))) {
    throw new Error('Use qualifi_team with default Atlas TLS settings.');
  }
  return { origin, access, password:access === 'team' ? password : undefined, secret };
}

function requireTeamPassword(password) {
  const expected = digest('Basic ' + Buffer.from('qualifi:' + password).toString('base64'));
  const failedAccessLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true,
    standardHeaders: true, legacyHeaders: false,
    requestWasSuccessful: req => req.teamAuthorized === true,
    message: 'Too many failed access attempts. Try again later.'
  });
  return (req, res, next) => {
    return failedAccessLimit(req, res, () => {
      if (!timingSafeEqual(expected,digest(req.get('Authorization') || ''))) {
        res.set('WWW-Authenticate','Basic realm="Qualifi team"').status(401).send('Team access required');
      } else {
        req.teamAuthorized = true;
        next();
      }
    });
  };
}

// Public access removes only the browser prompt. Applicant sessions still run in authRoutes.
export function teamAccess(password, access = 'team') {
  const gate = access === 'public' ? null : requireTeamPassword(password);
  return (req, res, next) => {
    if (['GET','HEAD'].includes(req.method) && ['/api/health','/api/ready'].includes(req.path)) return next();
    if (!req.secure) return res.status(403).send('HTTPS required');
    if (!gate) return next();
    res.set('Cache-Control','private, no-store');
    return gate(req, res, next);
  };
}

export async function teamOptions({ origin, access, password, secret }) {
  const db = mongoose.connection.db;
  if (db?.databaseName !== teamDatabase) throw new Error('Expected qualifi_team');
  await db.collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  const store = MongoStore.create({
    client: mongoose.connection.getClient(), dbName: teamDatabase,
    collectionName: 'sessions', autoRemove: 'disabled'
  });
  // Uploads are already validated and capped at 5 MiB. Keep bytes separate
  // from the nine application collections and the public React bundle.
  const pdfs = db.collection('privatePdfFiles');
  const files = {
    write: (key, bytes) => pdfs.insertOne({ _id:key, bytes }),
    remove: key => pdfs.deleteOne({ _id:key }),
    async read(record) {
      const row = await pdfs.findOne({ _id:record.storageKey }, { promoteBuffers:true });
      return row?.bytes?.length === record.sizeBytes ? row.bytes : null;
    }
  };
  return {
    apiOrigin:origin, clientOrigin:origin, cookieName:'__Secure-qualifi.team',
    team: { store, secret, authorize:teamAccess(password, access), files }
  };
}
