// Run with Node.js, no database or packages required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const collections = 'profiles skills jobs courses savedJobs applications learningProgress documents notifications'.split(' ');
const db = {};
const byId = new Map();
const oid = value => {
  assert.match(value.$oid, /^[0-9a-f]{24}$/);
  return value.$oid;
};
const date = value => {
  assert.equal(new Date(value.$date).toISOString(), value.$date);
  return value.$date;
};
const unique = keys => assert.equal(new Set(keys).size, keys.length, 'Duplicate key');
for (const name of collections) {
  const rows = JSON.parse(readFileSync(new URL('./' + name + '.json', import.meta.url), 'utf8'));
  assert.ok(rows.length);
  db[name] = rows;
  for (const row of rows) {
    assert.ok(date(row.createdAt) <= date(row.updatedAt));
    const id = oid(row._id);
    assert.ok(!byId.has(id));
    byId.set(id, { name, row });
  }
}
function get(name, id) {
  const record = byId.get(oid(id));
  assert.equal(record?.name, name, 'Bad reference to ' + name);
  return record.row;
}
for (const [name, fields] of Object.entries({
  profiles: ['authProvider','authSubject'], savedJobs: ['profileId','jobId'],
  applications: ['profileId','jobId'], learningProgress: ['profileId','courseId'],
  notifications: ['profileId','eventKey'], documents: ['storageKey'], courses: ['url']
})) {
  unique(db[name].map(row => JSON.stringify(fields.map(f => {
    assert.ok(row[f]);
    return row[f];
  }))));
}
unique(db.skills.flatMap(s => [s.name,...s.aliases].map(a => a.trim().toLowerCase())));
for (const {row} of byId.values()) {
  for (const [field, name] of Object.entries({profileId:'profiles',jobId:'jobs',courseId:'courses'})) {
    if (row[field]) get(name, row[field]);
  }
}
for (const [name, field] of [['profiles','skills'],['jobs','requirements'],['courses','coverage']]) {
  for (const row of db[name]) {
    if (name === 'courses') assert.ok(row.coverage.length);
    unique(row[field].map(item => {
      get('skills', item.skillId);
      if (name !== 'courses') assert.ok([1,2,3,null].includes(item[name === 'jobs' ? 'minimumLevel' : 'level']));
      return oid(item.skillId);
    }));
  }
}
for (const n of db.notifications) {
  const target = get({newJob:'jobs',applicationUpdate:'applications',milestone:'learningProgress'}[n.type], n.targetId);
  if (n.type !== 'newJob') assert.equal(oid(n.profileId), oid(target.profileId));
  if (n.readAt) assert.ok(date(n.readAt) >= date(n.createdAt));
}
for (const progress of db.learningProgress) {
  if (progress.status === 'inProgress') date(progress.startedAt);
  assert.equal(Boolean(progress.completedAt), progress.status === 'completed');
  if (progress.completedAt && progress.startedAt) assert.ok(date(progress.startedAt) <= date(progress.completedAt));
}
for (const job of db.jobs) {
  if (job.salary) {
    const [min,max] = [job.salary.minimum,job.salary.maximum].map(v => Number(v.$numberDecimal));
    assert.ok(min >= 0 && max >= min);
  }
}
function checkMatch(profile, job) {
  const required = job.requirements.filter(r => r.isMandatory);
  const gaps = [], unknown = [];
  for (const r of required) {
    const skill = profile.skills.find(s => oid(s.skillId) === oid(r.skillId));
    const name = get('skills',r.skillId).name;
    if (!skill) gaps.push(name);
    else if (r.minimumLevel !== null && skill.level === null) unknown.push(name);
    else if (r.minimumLevel !== null && skill.level < r.minimumLevel) gaps.push(name);
  }
  const count = required.length;
  return { percent: count ? Math.round(100*(count-gaps.length-unknown.length)/count) : null, gaps, unknown };
}
const [maya,sam,noor] = db.profiles;
const [frontend,engineer,design,content,trainee] = db.jobs;
assert.deepEqual(checkMatch(maya,frontend), {percent:67,gaps:['JavaScript'],unknown:[]});
assert.equal(frontend.minimumExperienceMonths - maya.experienceMonths, 6);
assert.equal(checkMatch(maya,content).percent,100);
assert.equal(checkMatch(noor,trainee).percent,null);
assert.deepEqual(checkMatch(sam,engineer).unknown,['TypeScript']);
assert.deepEqual(checkMatch(noor,design).unknown,['Accessibility']);
const js = db.skills.find(s => s.aliases.includes('JS'));
assert.ok(db.courses.some(c => c.isActive && c.title === 'JavaScript Forms Lab' && c.coverage.some(x => oid(x.skillId) === oid(js._id))));
const improved = structuredClone(maya);
improved.skills.find(s => oid(s.skillId) === oid(js._id)).level = 2;
assert.equal(checkMatch(improved,frontend).percent,100);
console.log('Passed: ' + collections.length + ' collections, ' + byId.size + ' documents. Maya: 67% -> 100% with JavaScript level 2.');
