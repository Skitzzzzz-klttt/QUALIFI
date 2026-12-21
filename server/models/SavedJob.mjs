import mongoose from 'mongoose';
import Profile from './Profile.mjs';
import Job from './Job.mjs';

const { Schema } = mongoose;

const savedJobSchema = new Schema({
  profileId: { type: Schema.Types.ObjectId, ref: Profile.modelName, required: true, immutable: true },
  jobId: { type: Schema.Types.ObjectId, ref: Job.modelName, required: true, immutable: true }
}, { collection: 'savedJobs', timestamps: true, versionKey: false });

// The database enforces this even when two save requests arrive together.
savedJobSchema.index({ profileId: 1, jobId: 1 }, { unique: true });

savedJobSchema.pre('save', async function () {
  if (!this.isNew) return;
  const session = this.$session();
  if (!await Profile.exists({ _id: this.profileId }).session(session)) {
    throw new Error('Bookmark references an unknown profile.');
  }
  if (!await Job.exists({ _id: this.jobId }).session(session)) {
    throw new Error('Bookmark references an unknown job.');
  }
});

function requireId(value) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new TypeError('Expected an ObjectId.');
  return value;
}

// The API must supply profileId from the authenticated session.
savedJobSchema.statics.forProfile = function (profileId) {
  return this.find({ profileId: requireId(profileId) }).sort({ createdAt: -1, _id: -1 });
};

savedJobSchema.statics.removeForProfile = function (profileId, jobId) {
  return this.deleteOne({ profileId: requireId(profileId), jobId: requireId(jobId) });
};

export default mongoose.model('SavedJob', savedJobSchema);
