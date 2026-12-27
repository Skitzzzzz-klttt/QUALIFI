import Profile from '../models/Profile.mjs';

// Used exclusively by the lesson and local tests. No database calls.
export function practiceAccounts() {
  const profiles = new Map();
  const emails = new Map();
  return {
    available: () => true,
    async create(fields) {
      const profile = new Profile(fields);
      await profile.validate();
      if (emails.has(fields.email)) return null;
      profiles.set(String(profile._id), profile);
      emails.set(fields.email, profile);
      return profile;
    },
    findLogin: email => emails.get(email),
    findProfile: id => profiles.get(id),
    async verifyEmail(id) {
      const profile = profiles.get(String(id));
      if (!profile || profile.authProvider !== 'local') return false;
      profile.emailVerifiedAt = new Date();
      profile.emailVerificationRequired = false;
      return true;
    },
    async resetPassword(id, passwordHash) {
      const profile = profiles.get(String(id));
      if (!profile || profile.authProvider !== 'local') return false;
      profile.passwordHash = passwordHash;
      profile.authVersion = (profile.authVersion ?? 0) + 1;
      return true;
    }
  };
}
