import { readFile } from 'node:fs/promises';
import { BSON } from 'mongodb';
import mongoose from 'mongoose';
import Skill from '../models/Skill.mjs';
import Job from '../models/Job.mjs';
import Course from '../models/Course.mjs';
import Profile from '../models/Profile.mjs';
import Application from '../models/Application.mjs';
import SavedJob from '../models/SavedJob.mjs';
import LearningProgress from '../models/LearningProgress.mjs';
import Document from '../models/Document.mjs';
import Notification from '../models/Notification.mjs';

export const developmentDatabase = 'qualifi_dev';
export const teamDatabase = 'qualifi_team';
const models = [Skill, Job, Course, Profile, Application, SavedJob, LearningProgress, Document, Notification];

export async function prepareDevelopment() {
  return prepareCatalogue(developmentDatabase);
}

export async function prepareTeam() {
  return prepareCatalogue(teamDatabase);
}

async function prepareCatalogue(expected) {
  const db = mongoose.connection.db;
  if (db?.databaseName !== expected) throw new Error('Expected ' + expected);
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  // createIndexes is additive. Never drop an existing index or recreate a collection.
  for (const model of models) {
    if (!existing.has(model.collection.name)) await model.createCollection();
    await model.createIndexes();
  }
  const added = {};
  for (const model of [Skill, Job, Course]) {
    const name = model.collection.name;
    const url = new URL('./sample/' + name + '.json', import.meta.url);
    const rows = BSON.EJSON.parse(await readFile(url, 'utf8'), { relaxed: false });
    // Use the driver so timestamps and BSON numeric types are preserved exactly.
    const result = await db.collection(name).bulkWrite(rows.map(({ _id, ...fields }) => ({
      updateOne: { filter: { _id }, update: { $setOnInsert: fields }, upsert: true }
    })));
    added[name] = result.upsertedCount;
  }
  return added;
}
