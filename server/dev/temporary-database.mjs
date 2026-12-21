import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { readFile } from 'node:fs/promises';
import { BSON } from 'mongodb';
import Skill from '../models/Skill.mjs';
import Job from '../models/Job.mjs';
import Course from '../models/Course.mjs';

async function readSample(name) {
  const file = new URL('../seeds/sample/' + name + '.json', import.meta.url);
  return BSON.EJSON.parse(await readFile(file, 'utf8'));
}

// Always start an isolated loopback database. Never read MONGODB_URI here.
export async function openPracticeDatabase({ withJobs = false, withCourses = false } = {}) {
  const mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  async function close() {
    try {
      await mongoose.disconnect();
    } finally {
      await mongo.stop();
    }
  }
  try {
    await mongoose.connect(mongo.getUri('qualifi_practice'), { autoIndex: false, autoCreate: false });
    await Skill.insertMany(await readSample('skills'));
    if (withJobs) await Job.insertMany(await readSample('jobs'));
    if (withCourses) await Course.insertMany(await readSample('courses'));
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}
