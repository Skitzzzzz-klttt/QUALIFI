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
    findProfile: id => profiles.get(id)
  };
}
