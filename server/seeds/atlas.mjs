import { appendFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { MongoClient, BSON } from 'mongodb';
import './sample/verify.mjs';

const names = ['skills','profiles','jobs','courses','savedJobs','applications','learningProgress','documents','notifications'];
const samples = names.map(name => {
  const raw = readFileSync(new URL('./sample/' + name + '.json', import.meta.url), 'utf8');
  const rows = BSON.EJSON.parse(raw, { relaxed: false });
  for (const row of rows) {
    assert(row._id instanceof BSON.ObjectId);
    assert(row.createdAt instanceof Date && row.updatedAt instanceof Date);
    if (row.salary) assert(row.salary.minimum instanceof BSON.Decimal128);
    assert.deepEqual(BSON.deserialize(BSON.serialize(row), { promoteValues: false }), row);
  }
  return [name, rows];
});
console.log('BSON round-trip passed for all sample records.');
if (process.argv[2] === '--check') process.exit(0);

const uri = process.env.MONGODB_URI;
if (!uri?.startsWith('mongodb+srv://')) {
  console.error('Set a MongoDB Atlas SRV connection string in server/.env.');
  process.exit(1);
}
let client;
let stage = 'connect';
function report(message) {
  console.log(message);
  if (process.env.QUALIFI_IMPORT_STATUS) appendFileSync(process.env.QUALIFI_IMPORT_STATUS, message + '\n');
}
try {
  report('Connecting to Atlas');
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 12000 });
  await client.connect();
  const db = client.db('qualifi_sample');
  await db.command({ ping: 1 });
  if (process.argv[2] === '--ping') {
    stage = 'check sample database access';
    await db.collection('skills').findOne({}, { projection: { _id: 1 } });
    console.log('Connected to Atlas. Read access verified. No records changed.');
  } else {
    await seed(db);
  }
} catch (error) {
  const code = String(error.code ?? error.cause?.code ?? '').replace(/[^A-Za-z0-9_]/g, '');
  report('Stopped at ' + stage + '. ' + error.name + ' ' + code);
  process.exitCode = 1;
} finally {
  await client?.close();
}

async function seed(db) {
  const pending = [];
  for (const [name, rows] of samples) {
    stage = 'check ' + name;
    const existing = await db.collection(name).find({}, { promoteValues: false }).limit(rows.length + 1).toArray();
    const missing = new Map(rows.map(row => [row._id.toHexString(),row]));
    for (const record of existing) {
      const id = record._id.toHexString();
      assert.deepEqual(record, missing.get(id));
      missing.delete(id);
    }
    if (missing.size) pending.push([name, [...missing.values()]]);
  }
  for (const [name, rows] of pending) {
    stage = 'insert ' + name;
    await db.collection(name).insertMany(rows);
  }
  for (const [name, rows] of samples) {
    stage = 'verify ' + name;
    const records = await db.collection(name).find({}, { promoteValues: false }).limit(rows.length + 1).toArray();
    assert.equal(records.length, rows.length);
    for (const row of rows) assert.deepEqual(records.find(r => row._id.equals(r._id)), row);
    report(name + ' ' + rows.length);
  }
  report('Verified qualifi_sample in Atlas.');
}
