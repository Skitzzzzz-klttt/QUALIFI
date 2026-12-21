import mongoose from 'mongoose';
import Job from './Job.mjs';
import Application from './Application.mjs';
import LearningProgress from './LearningProgress.mjs';
import { profileOwned, requireId } from './shared/profileOwned.mjs';

const targets = { newJob: Job, applicationUpdate: Application, milestone: LearningProgress };
const { Schema } = mongoose;
const notificationSchema = new Schema({
  eventKey: { type: String, trim: true, required: true, immutable: true },
  type: { type: String, enum: Object.keys(targets), required: true, immutable: true },
  targetId: {
    type: Schema.Types.ObjectId, required: true, immutable: true,
    ref() { return targets[this.type].modelName; }
  },
  message: { type: String, trim: true, required: true },
  readAt: { type: Date, default: null }
}, { collection: 'notifications', timestamps: true, versionKey: false });

notificationSchema.plugin(profileOwned);
notificationSchema.index({ profileId: 1, eventKey: 1 }, { unique: true });
notificationSchema.index({ profileId: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ profileId: 1, readAt: 1 });

notificationSchema.pre('save', async function () {
  if (!this.isNew) return;
  const filter = { _id: this.targetId };
  if (this.type !== 'newJob') filter.profileId = this.profileId;
  if (!await targets[this.type].exists(filter).session(this.$session())) {
    throw new Error('Notification target is missing or belongs to another profile.');
  }
});

notificationSchema.statics.unreadForProfile = function (profileId) {
  return this.forProfile(profileId).where({ readAt: null });
};

notificationSchema.statics.markReadForProfile = function (profileId, notificationId) {
  return this.findOneAndUpdate(
    { profileId: requireId(profileId), _id: requireId(notificationId), readAt: null },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after', runValidators: true }
  );
};

export default mongoose.model('Notification', notificationSchema);
