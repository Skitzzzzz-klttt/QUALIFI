import Profile from '../models/Profile.mjs';
import { registrations } from './registrations.mjs';

const practice = () => Profile.db.name === 'qualifi_practice' && Profile.db.readyState === 1;

// The practice launcher holds a single grant in memory. No HTTP request can grant access.
export function createLocalAdmin() {
  let adminId = null;
  function canView(profile) {
    return practice() && adminId !== null && String(profile._id) === adminId;
  }
  return {
    canView,
    clear() { adminId = null; },
    async select(email) {
      if (!practice()) return false;
      const profile = await Profile.findOne({ authProvider:'local', authSubject:email.trim().toLowerCase() })
        .select('_id').lean();
      if (!profile) return false;
      adminId = String(profile._id);
      return true;
    },
    async list(req, res) {
      if (!canView(req.profile)) return res.status(403).json({ error:'Admin access required.' });
      const data = await registrations(Profile.db.db.collection('profiles'), req.query);
      if (!data) return res.status(400).json({ error:'Invalid account filters.' });
      res.json(data);
    }
  };
}
