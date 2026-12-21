import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../app.mjs';
import { openPracticeDatabase } from '../dev/temporary-database.mjs';
import Job from '../models/Job.mjs';

test('public job search and details with a temporary MongoDB database', async t => {
  const close = await openPracticeDatabase({ withJobs: true });
  const server = createApp().listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/jobs';
  async function get(path, expected = 200) {
    const res = await fetch(base + path);
    const body = await res.json();
    assert.equal(res.status, expected, path + JSON.stringify(body));
    return body;
  }
  const titles = async query => (await get('?' + query)).jobs.map(job => job.title);
  const junior = 'Junior Frontend Developer';
  const ui = 'UI Engineer';
  const pay = 'currency=aed&period=month&';
  const rows = (await get('')).jobs;
  const id = title => rows.find(row => row.title === title)._id;
  await t.test('summaries are newest first with stable pagination and public fields', async () => {
    assert.equal(rows.length, 5);
    assert.equal(rows[0].title, 'Digital Studio Trainee');
    assert.equal(rows[0].description, undefined);
    assert.equal(rows[0].status, undefined);
    assert.deepEqual((await get('?page=2&limit=2')).jobs, rows.slice(2, 4));
    assert.deepEqual(await titles('page=4&limit=2'), []);
  });
  await t.test('literal keywords match title, company, description and skill aliases', async () => {
    assert.deepEqual(await titles('q=frontEND'), [junior]);
    assert.deepEqual(await titles('q=cedar'), ['Web Content Assistant', junior]);
    assert.deepEqual(await titles('q=interactive'), [junior]);
    assert.deepEqual(await titles('q=JS'), [ui, junior]);
    assert.deepEqual(await titles('q=.*'), []);
    assert.deepEqual(await titles('q=C%2B%2B'), []);
    assert.deepEqual(await titles('q=JS&workMode=hybrid&location=dubai&industry=Digital+services'), [junior]);
    assert.deepEqual(await titles('industry=Digital'), []);
    assert.deepEqual(await titles('location=London'), []);
  });
  await t.test('inclusive salary overlap respects currency, period and decimal boundaries', async () => {
    assert.deepEqual(await titles(pay + 'minSalary=7500&maxSalary=9000'), [ui, junior]);
    assert.deepEqual(await titles(pay + 'minSalary=7500.0000000000000001'), [ui]);
    assert.deepEqual(await titles(pay + 'maxSalary=5999.99'), ['Web Content Assistant']);
    assert.deepEqual(await titles('currency=USD&period=month&minSalary=0'), []);
    assert.deepEqual(await titles('currency=AED&period=year&minSalary=0'), []);
    assert.deepEqual(await titles('salary=undisclosed'), ['Digital Studio Trainee', 'Product Design Intern']);
    assert.equal((await titles('salary=disclosed')).length, 3);
  });
  await t.test('job details include separate skills, experience and qualifications', async () => {
    const { job } = await get('/' + id(junior));
    assert.equal(job.salary.minimum.$numberDecimal, '6000.00');
    assert.equal(job.minimumExperienceMonths, 12);
    assert.deepEqual(job.requirements.map(r => [r.name, r.minimumLevel, r.isMandatory]), [
      ['HTML', 1, true], ['CSS', 1, true], ['JavaScript', 2, true], ['React', 1, false]
    ]);
    assert.equal(job.status, undefined);
    assert.equal(job.createdAt, undefined);
    assert.equal((await get('/' + id(ui))).job.formalRequirements[0].title, 'BSc Computing');
    assert.equal((await get('/' + id('Web Content Assistant'))).job.minimumExperienceMonths, 0);
    assert.equal((await get('/' + id('Digital Studio Trainee'))).job.salary, undefined);
  });
  const sample = { title: 'Extra job', company: 'Demo', industry: 'Retail', location: 'London',
    description: 'Example', applicationUrl: 'https://example.org', status: 'published',
    publishedAt: new Date(Date.now() - 60000) };
  await t.test('missing, draft, closed, future and expired jobs are unavailable by ID and keyword', async () => {
    const missing = await get('/ffffffffffffffffffffffff', 404);
    for (const override of [{ status: 'draft' }, { status: 'closed' },
      { publishedAt: new Date(Date.now() + 60000) }, { expiresAt: new Date(Date.now() - 1000) }]) {
      const row = await Job.create({ ...sample, ...override });
      assert.deepEqual(await get('/' + row.id, 404), missing);
    }
    assert.deepEqual(await titles('q=Extra'), []);
    assert.equal((await titles('')).length, 5);
  });
  await t.test('zero salary is disclosed and can be filtered independently', async () => {
    await Job.create({ ...sample, salary: { minimum: '0', maximum: '0', currency: 'AED', period: 'month' } });
    assert.deepEqual(await titles(pay + 'maxSalary=0'), ['Extra job']);
    assert.deepEqual(await titles('industry=Retail&salary=undisclosed'), []);
    assert.deepEqual(await titles('industry=Retail&salary=disclosed'), ['Extra job']);
  });
});
