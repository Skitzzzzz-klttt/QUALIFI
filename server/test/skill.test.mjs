import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BSON } from 'mongodb';
import Skill from '../models/Skill.mjs';

const rows = BSON.EJSON.parse(readFileSync(new URL('../seeds/sample/skills.json', import.meta.url), 'utf8'));

test('all eight sample skills preserve their IDs, names, aliases and timestamps', async () => {
  assert.equal(Skill.collection.name, 'skills');
  assert.equal(rows.length, 8);
  for (const row of rows) {
    const skill = new Skill(row);
    await skill.validate();
    assert.deepEqual(skill.toObject(), row);
  }
});

test('JS, ECMAScript and JavaScript resolve to the same ID', () => {
  const lookup = Skill.buildLookup(rows);
  const id = rows.find(row => row.name === 'JavaScript')._id;
  for (const label of [' js ', 'ECMAScript', 'JAVASCRIPT']) assert.equal(lookup(label), id);
  assert.equal(lookup('unknown'), null);
});

test('ambiguous catalogue entries fail instead of overwriting another skill', () => {
  for (const name of ['JS', ' javascript ']) {
    assert.throws(() => Skill.buildLookup([...rows, new Skill({ name })]), /Ambiguous/);
  }
});

test('trim labels and allow skills without aliases', async () => {
  const skill = new Skill({ name: ' Git ' });
  await skill.validate();
  assert.equal(skill.name, 'Git');
  assert.equal(skill.aliases.length, 0);
});

test('reject missing names, malformed aliases and duplicate spellings', async () => {
  for (const input of [{}, { name: ' ' }, ...[null, 'JS', [' '], ['js', ' JS '], ['javascript']].map(aliases => ({ name: 'JavaScript', aliases }))]) {
    await assert.rejects(new Skill(input).validate(), { name: 'ValidationError' });
  }
});
