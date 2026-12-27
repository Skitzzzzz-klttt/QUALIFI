import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import session from 'express-session';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, matchesPassword } from './password.mjs';
import { mongoAccounts } from './accounts.mjs';
import { passwordResetService } from './passwordReset.mjs';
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

export function authRoutes({ accounts = mongoAccounts, passwordReset = passwordResetService(), team, localAdmin,
  requireEmailVerification: localVerification = passwordReset.enabled,
  clientOrigin, apiOrigin, cookieName = 'qualifi.sid' }) {
  const requireEmailVerification = Boolean(team) || process.env.NODE_ENV === 'production' ||
    process.env.REQUIRE_EMAIL_VERIFICATION === 'true' || localVerification;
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
  function sendCodeLater(email, purpose) {
    setImmediate(() => passwordReset.issue(email, accounts, purpose).catch(error => {
      const status = Number.isInteger(error.providerStatus) ? ' (provider HTTP ' + error.providerStatus + ')' : '';
      console.error('Account email could not be issued' + status + '.');
    }));
  }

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
    if (requireEmailVerification && !passwordReset.enabled) {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
    }
    const profile = await accounts.create({
      authProvider: 'local', authSubject: input.email, email: input.email,
      displayName: name, passwordHash: await hashPassword(input.password),
      ...(requireEmailVerification && { emailVerificationRequired: true })
    });
    if (!profile) return res.status(409).json({ error: 'Registration unavailable for this email' });
    if (requireEmailVerification) sendCodeLater(input.email, 'verify');
    res.status(201).json({ profile: identity(profile), verificationRequired: requireEmailVerification });
  });

  // 2. Authentication. Only a successful password check creates a signed-in session.
  router.post('/auth/login', limit, async (req, res) => {
    const input = credentials(req.body);
    if (!accounts.available()) return res.status(503).json({ error: 'Database unavailable' });
    const profile = input && await accounts.findLogin(input.email);
    if (!input || !await matchesPassword(input.password, profile?.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if ((requireEmailVerification || profile.emailVerificationRequired) && !profile.emailVerifiedAt) {
      if (!passwordReset.enabled) {
        return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
      }
      sendCodeLater(input.email, 'verify');
      return res.status(403).json({ error: 'Verify your email before logging in.', code: 'EMAIL_VERIFICATION_REQUIRED' });
    }
    await promisify(req.session.regenerate).call(req.session);
    req.session.profileId = String(profile._id);
    req.session.authVersion = profile.authVersion ?? 0;
    await promisify(req.session.save).call(req.session);
    res.json({ profile: identity(profile) });
  });

  const resetLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many attempts. Try again later.' }
  });
  function resetEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
  }
  router.post('/auth/resend-verification', resetLimit, async (req, res) => {
    const email = resetEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!passwordReset.enabled || !accounts.available()) {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
    }
    sendCodeLater(email, 'verify');
    res.status(202).json({ message: 'If verification is needed, a code will be sent.' });
  });
  router.post('/auth/verify-email', resetLimit, async (req, res) => {
    const email = resetEmail(req.body?.email);
    const { code } = req.body ?? {};
    if (!email || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter a valid email and six-digit code.' });
    }
    if (!passwordReset.enabled || !accounts.available()) {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
    }
    const invalid = () => res.status(400).json({ error: 'Invalid or expired verification code.' });
    if (!await passwordReset.verify(email, code, 'verify')) return invalid();
    const profile = await accounts.findLogin(email);
    if (!profile || !await accounts.verifyEmail(profile._id)) return invalid();
    res.json({ message: 'Email verified. Please log in.' });
  });
  router.post('/auth/forgot-password', resetLimit, async (req, res) => {
    const email = resetEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!passwordReset.enabled || !accounts.available()) {
      return res.status(503).json({ error: 'Password reset is temporarily unavailable.' });
    }
    // Keep account lookup and email delivery out of the response timing.
    sendCodeLater(email, 'reset');
    res.status(202).json({ message: 'If this email is registered, a reset code will be sent.' });
  });
  router.post('/auth/reset-password', resetLimit, async (req, res) => {
    const email = resetEmail(req.body?.email);
    const { code, password } = req.body ?? {};
    if (!email || typeof code !== 'string' || !/^\d{6}$/.test(code) ||
        typeof password !== 'string' || password.length < 15 || password.length > 128) {
      return res.status(400).json({ error: 'Enter a six-digit code and a password of 15–128 characters.' });
    }
    if (!passwordReset.enabled || !accounts.available()) {
      return res.status(503).json({ error: 'Password reset is temporarily unavailable.' });
    }
    const invalid = () => res.status(400).json({ error: 'Invalid or expired reset code.' });
    if (!await passwordReset.verify(email, code)) return invalid();
    const profile = await accounts.findLogin(email);
    if (!profile || !await accounts.resetPassword(profile._id, await hashPassword(password))) return invalid();
    res.json({ message: 'Password updated. Please log in.' });
  });

  // 3. Middleware runs before each protected handler, including after a page refresh.
  async function requireLogin(req, res, next) {
    const id = req.session.profileId;
    if (!id) return res.status(401).json({ error: 'Sign in first' });
    if (!accounts.available()) return res.status(503).json({ error: 'Database unavailable' });
    req.profile = await accounts.findProfile(id);
    if (!req.profile) return res.status(401).json({ error: 'Sign in first' });
    if ((requireEmailVerification || req.profile.emailVerificationRequired) && !req.profile.emailVerifiedAt) {
      return res.status(401).json({ error: 'Sign in first' });
    }
    if ((req.session.authVersion ?? 0) !== (req.profile.authVersion ?? 0)) {
      return res.status(401).json({ error: 'Sign in first' });
    }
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
