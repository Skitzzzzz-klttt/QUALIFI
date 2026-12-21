// autoIndex is disabled. Share concurrent first writes within one model/database.
// Discard a failed build so the next request can retry.
export function indexGuard(model) {
  const builds = new WeakMap();
  return function ensureIndexes() {
    const database = model.db.db;
    if (!builds.has(database)) {
      builds.set(database, model.createIndexes().catch(error => {
        builds.delete(database);
        throw error;
      }));
    }
    return builds.get(database);
  };
}
