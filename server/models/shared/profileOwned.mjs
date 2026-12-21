import mongoose from 'mongoose';
import Profile from '../Profile.mjs';

export function requireId(value) {
  if (!mongoose.isObjectIdOrHexString(value)) throw new TypeError('Expected an ObjectId.');
  return value;
}

// Callers supply the authenticated profile ID separately from any submitted form.
export function profileOwned(schema, { sortBy = 'createdAt' } = {}) {
  schema.add({
    profileId: {
      type: mongoose.Schema.Types.ObjectId, ref: Profile.modelName,
      required: true, immutable: true
    }
  });

  schema.pre('save', async function () {
    if (this.isNew && !await Profile.exists({ _id: this.profileId }).session(this.$session())) {
      throw new Error('Record references an unknown profile.');
    }
  });

  schema.statics.forProfile = function (profileId) {
    return this.find({ profileId: requireId(profileId) }).sort({ [sortBy]: -1, _id: -1 });
  };
}
