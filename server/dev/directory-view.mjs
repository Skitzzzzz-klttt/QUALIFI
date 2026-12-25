import { isDeepStrictEqual } from 'node:util';

export const directoryName = 'registration_directory';
export const database = 'qualifi_team';
const pipeline = [
  { $match: { authProvider: 'local' } },
  { $project: { _id: 0, displayName: 1, email: 1, createdAt: 1 } }
];

// Only the owner's setup command calls this. Never replace an existing object.
export async function ensureDirectory(db) {
  if (db.databaseName !== database) throw new Error('Wrong database');
  const inspect = name => db.listCollections({ name }).next();
  if ((await inspect('profiles'))?.type !== 'collection') throw new Error('Missing profiles');
  const existing = await inspect(directoryName);
  if (!existing) {
    await db.createCollection(directoryName, { viewOn: 'profiles', pipeline });
  }
  const view = existing ?? await inspect(directoryName);
  if (view?.type !== 'view' || view.options.viewOn !== 'profiles' ||
      !isDeepStrictEqual(view.options.pipeline, pipeline)) {
    throw new Error('Unexpected directory definition');
  }
  await db.collection(directoryName).findOne({}, { projection:{ email:1 } });
  return existing ? 'verified' : 'created';
}

// Names select the data source, never permissions. Atlas enforces each user's rights.
export function viewerSource(username) {
  if (username === 'qualifi_viewer') return 'profiles';
  if (typeof username === 'string' && /^qualifi_[a-z0-9][a-z0-9_-]{0,39}_viewer$/.test(username)) {
    return directoryName;
  }
  throw new Error('Use your assigned QUALIFI reader username.');
}
