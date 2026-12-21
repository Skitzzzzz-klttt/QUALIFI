import mongoose from 'mongoose';
import Course from './Course.mjs';
import { profileOwned, requireId } from './shared/profileOwned.mjs';

const { Schema } = mongoose;
const progressSchema = new Schema({
  courseId: { type: Schema.Types.ObjectId, ref: Course.modelName, required: true, immutable: true },
  status: { type: String, enum: ['planned', 'inProgress', 'completed'], required: true, default: 'planned' },
  startedAt: { type: Date, required() { return this.status === 'inProgress'; } },
  completedAt: { type: Date, required() { return this.status === 'completed'; } }
}, { collection: 'learningProgress', timestamps: true, versionKey: false });

progressSchema.plugin(profileOwned, { sortBy: 'updatedAt' });
progressSchema.index({ profileId: 1, courseId: 1 }, { unique: true });

progressSchema.pre('validate', function () {
  if (this.status === 'planned' && this.startedAt) {
    this.invalidate('startedAt', 'A planned course has not started.');
  }
  if (this.completedAt && this.status !== 'completed') {
    this.invalidate('completedAt', 'Only completed courses have a completion date.');
  } else if (this.startedAt && this.completedAt && this.completedAt < this.startedAt) {
    this.invalidate('completedAt', 'Completion cannot precede the start date.');
  }
});

progressSchema.pre('save', async function () {
  if (this.isNew && !await Course.exists({ _id: this.courseId }).session(this.$session())) {
    throw new Error('Learning progress references an unknown course.');
  }
});

progressSchema.statics.planForProfile = function (profileId, courseId) {
  return this.create({ profileId: requireId(profileId), courseId: requireId(courseId) });
};

// Save the full document so date validation sees the previous start time.
// Completion records a learning milestone only. Proficiency stays self-reported.
progressSchema.statics.updateStatusForProfile = async function (profileId, courseId, status) {
  if (!this.schema.path('status').enumValues.includes(status)) throw new TypeError('Invalid learning status.');
  const record = await this.findOne({ profileId: requireId(profileId), courseId: requireId(courseId) });
  if (!record || record.status === status) return record;

  // Reject stale changes if another tab has already advanced this course.
  record.$where = { profileId: record.profileId, status: record.status, updatedAt: record.updatedAt };
  record.status = status;
  if (status === 'planned') record.startedAt = undefined;
  if (status === 'inProgress') record.startedAt ??= new Date();
  record.completedAt = status === 'completed' ? new Date() : undefined;
  return record.save();
};

export default mongoose.model('LearningProgress', progressSchema);
