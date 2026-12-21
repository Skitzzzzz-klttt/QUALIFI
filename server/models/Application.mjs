import mongoose from 'mongoose';
import Profile from './Profile.mjs';
import Job from './Job.mjs';

const { Schema } = mongoose;
export const statuses = [
  'applied', 'underReview', 'interview', 'offered', 'accepted', 'rejected', 'withdrawn'
];

const applicationSchema = new Schema({
  profileId: { type: Schema.Types.ObjectId, ref: Profile.modelName, required: true, immutable: true },
  jobId: { type: Schema.Types.ObjectId, ref: Job.modelName, required: true, immutable: true },
  status: { type: String, enum: statuses, required: true, default: 'applied' },
  // The applicant may log a previous submission, so this can differ from createdAt.
  appliedAt: { type: Date, required: true },
  source: { type: String, enum: ['manual', 'employer'], required: true, default: 'manual' },
  notes: { type: String, trim: true, minlength: 1 }
}, { collection: 'applications', timestamps: true, versionKey: false });

applicationSchema.index({ profileId: 1, jobId: 1 }, { unique: true });

applicationSchema.pre('save', async function () {
  if (!this.isNew) return;
  const session = this.$session();
  if (!await Profile.exists({ _id: this.profileId }).session(session)) {
    throw new Error('Application references an unknown profile.');
  }
  if (!await Job.exists({ _id: this.jobId }).session(session)) {
    throw new Error('Application references an unknown job.');
  }
});

function requireId(value) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new TypeError('Expected an ObjectId.');
  return value;
}

// Pass profileId from the authenticated session, separately from applicant input.
applicationSchema.statics.recordForProfile = function (profileId, { jobId, appliedAt, status, notes }) {
  return this.create({
    profileId: requireId(profileId), jobId: requireId(jobId),
    appliedAt, status, notes, source: 'manual'
  });
};

applicationSchema.statics.forProfile = function (profileId) {
  return this.find({ profileId: requireId(profileId) }).sort({ appliedAt: -1, _id: -1 });
};

applicationSchema.statics.updateStatusForProfile = function (profileId, applicationId, status) {
  if (!statuses.includes(status)) throw new TypeError('Invalid application status.');
  return this.updateForProfile(profileId, applicationId, { status });
};

applicationSchema.statics.updateForProfile = function (profileId, applicationId, { status, notes }) {
  if (status === undefined && notes === undefined) throw new TypeError('No changes supplied.');
  const update = { $set: { source: 'manual' } };
  if (status !== undefined) {
    if (!statuses.includes(status)) throw new TypeError('Invalid application status.');
    update.$set.status = status;
  }
  if (notes === null) update.$unset = { notes: 1 };
  else if (notes !== undefined) update.$set.notes = notes;
  return this.findOneAndUpdate(
    { profileId: requireId(profileId), _id: requireId(applicationId) },
    update,
    { returnDocument: 'after', runValidators: true }
  );
};

export default mongoose.model('Application', applicationSchema);
