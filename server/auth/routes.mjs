import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import session from 'express-session';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, matchesPassword } from './password.mjs';
import { mongoAccounts } from './accounts.mjs';
import { profileRoutes } from '../routes/profile.mjs';
import { savedJobRoutes } from '../routes/savedJobs.mjs';
import { applicationRoutes } from '../routes/applications.mjs';
import { learningProgressRoutes } from '../routes/learningProgress.mjs';
import { documentRoutes } from '../routes/documents.mjs';
import { notificationRoutes } from '../routes/notifications.mjs';
import { loadJobMatch, opportunities } from '../controllers/jobMatch.mjs';
import { recommendForJob } from '../controllers/recommendations.mjs';

function credentials(body) {
  if (typeof body?.email !== 'string' || typeof body.password !== 'string') return null;
  const email = body.email.trim().toLowerCase();
  const password = body.password; // Spaces are part of a password.
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (password.length < 15 || password.length > 128) return null;
  return { email, password };
}

export function authRoutes({ accounts = mongoAccounts, clientOrigin, apiOrigin, cookieName = 'qualifi.sid', team, localAdmin }) {
  // Only return fields needed to identify the signed-in applicant and show their navigation.
  function identity(profile) {
    const result = { id: String(profile._id), displayName: profile.displayName };
    if (localAdmin?.canView(profile)) result.isAdmin = true;
    return result;
  }
  const router = Router();
  const origins = new Set([clientOrigin, apiOrigin]);
  const cookie = { httpOnly: true, sameSite: 'lax', path: '/api', secure: apiOrigin.startsWith('https:') };
  const limit = rateLimit({
    windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in a minute.' }
  });

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.get('Origin');
      if ((origin || team) && !origins.has(origin)) return res.status(403).json({ error: 'Origin not allowed' });
      const upload = req.method === 'POST' && /^\/documents\/?$/i.test(req.path) && req.is('multipart/form-data');
      if (req.method !== 'DELETE' && !upload && !req.is('application/json')) {
        return res.status(415).json({ error: 'Send JSON' });
      }
    }
    next();
  });

  // Local lessons have disposable sessions. Hosted sessions survive a server restart.
  router.use(session({
    name: cookieName, secret: team?.secret ?? randomBytes(32).toString('hex'),
    store: team?.store,
    resave: false, saveUninitialized: false,
    cookie: { ...cookie, maxAge: 30 * 60 * 1000 }
  }));

  // 1. Register an applicant. Ignore client-supplied IDs, roles and provider fields.
  router.post('/auth/register', limit, async (req, res) => {
    const input = credentials(req.body);
    const name = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    if (!input || !name || name.length > 100) {
      return res.status(400).json({ error: 'Use a name, valid email and 15–128 character password.' });
    }
    if (!accounts.available()) return res.status(503).json({ error: 'Database unavailable' });
    const profile = await accounts.create({
      authProvider: 'local', authSubject: input.email, email: input.email,
      displayName: name, passwordHash: await hashPassword(input.password)
    });
    if (!profile) return res.status(409).json({ error: 'Registration unavailable for this email' });
    res.status(201).json({ profile: identity(profile) });
  });

  // 2. Authentication. Only a successful password check creates a signed-in session.
  router.post('/auth/login', limit, async (req, res) => {
    const input = credentials(req.body);
    if (!accounts.available()) return res.status(503).json({ error: 'Database unavailable' });
    const profile = input && await accounts.findLogin(input.email);
    if (!input || !await matchesPassword(input.password, profile?.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    await promisify(req.session.regenerate).call(req.session);
    req.session.profileId = String(profile._id);
    await promisify(req.session.save).call(req.session);
    res.json({ profile: identity(profile) });
  });

  // 3. Middleware runs before each protected handler, including after a page refresh.
  async function requireLogin(req, res, next) {
    const id = req.session.profileId;
    if (!id) return res.status(401).json({ error: 'Sign in first' });
    if (!accounts.available()) return res.status(503).json({ error: 'Database unavailable' });
    req.profile = await accounts.findProfile(id);
    if (!req.profile) return res.status(401).json({ error: 'Sign in first' });
    next();
  }

  router.get('/auth/me', requireLogin, (req, res) => res.json({ profile: identity(req.profile) }));
  if (localAdmin) router.get('/admin/accounts', requireLogin, localAdmin.list);
  router.get('/opportunities', requireLogin, opportunities);
  router.use('/profile', requireLogin, profileRoutes);
  router.use('/saved-jobs', requireLogin, savedJobRoutes());
  router.use('/applications', requireLogin, applicationRoutes);
  router.use('/learning-progress', requireLogin, learningProgressRoutes);
  router.use('/documents', requireLogin, documentRoutes());
  router.use('/notifications', requireLogin, notificationRoutes);
  router.get('/jobs/:id/match', requireLogin, loadJobMatch, (_req, res) => res.json({ match: res.locals.match }));
  router.get('/jobs/:id/recommendations', requireLogin, loadJobMatch, recommendForJob);

  // 4. Authorisation. A URL identifies the requested profile, never the caller.
  router.get('/profiles/:id', requireLogin, (req, res) => {
    if (req.params.id !== String(req.profile._id)) {
      return res.status(403).json({ error: 'This profile is private' });
    }
    res.json({ profile: req.profile });
  });

  // 5. Destroy the server-side session and expire the browser cookie.
  router.post('/auth/logout', async (req, res) => {
    await promisify(req.session.destroy).call(req.session);
    res.clearCookie(cookieName, cookie).sendStatus(204);
  });
  return router;
}
