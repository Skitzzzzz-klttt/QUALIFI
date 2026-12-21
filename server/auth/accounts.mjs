import Profile from '../models/Profile.mjs';

// The login identity uses the existing unique provider/subject pair.
export const mongoAccounts = {
  available: () => Profile.db.readyState === 1,
  async create(fields) {
    // Atlas autoIndex is disabled. Enforce uniqueness before accepting registrations.
    await Profile.collection.createIndex({ authProvider: 1, authSubject: 1 }, { unique: true });
    try {
      return await Profile.create(fields);
    } catch (error) {
      if (error.code === 11000) return null;
      throw error;
    }
  },
  findLogin(email) {
    return Profile.findOne({ authProvider: 'local', authSubject: email }).select('+passwordHash');
  },
  findProfile(id) {
    return Profile.findById(id);
  }
};
