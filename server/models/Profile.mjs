import mongoose from 'mongoose';
import Skill from './Skill.mjs';

const { Schema } = mongoose;
const requiredText = { type: String, required: true, trim: true };
const optionalText = { type: String, trim: true, minlength: 1 };

// Document arrays otherwise wrap a single object in a list before validation.
function requireArray(value) {
  if (!Array.isArray(value)) throw new TypeError('Expected an array.');
  return value;
}

const profileSkill = new Schema({
  skillId: { type: Schema.Types.ObjectId, ref: Skill.modelName, required: true },
  level: {
    type: Schema.Types.Int32,
    default: null,
    validate: value => value === null || [1, 2, 3].includes(value)
  }
}, { _id: false });

const qualification = new Schema({
  kind: { type: String, required: true, enum: ['degree', 'certification'] },
  title: requiredText,
  issuer: optionalText,
  awardedAt: Date,
  expiresAt: Date
}, { _id: false });

qualification.pre('validate', function () {
  if (this.awardedAt && this.expiresAt && this.expiresAt <= this.awardedAt) {
    this.invalidate('expiresAt', 'Expiry must be after the award date.');
  }
});

const profileSchema = new Schema({
  authProvider: { ...requiredText, select: false, immutable: true },
  authSubject: { ...requiredText, select: false, immutable: true },
  // Existing sample profiles use the mock provider and cannot sign in.
  passwordHash: {
    type: String, select: false,
    required() { return this.authProvider === 'local' && (this.isNew || this.isSelected('passwordHash')); }
  },
  authVersion: { type: Number, select: false },
  emailVerificationRequired: { type: Boolean, select: false },
  emailVerifiedAt: { type: Date, select: false },
  displayName: requiredText,
  email: { ...requiredText, select: false, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  location: optionalText,
  careerGoal: optionalText,
  portfolioUrl: {
    ...optionalText,
    validate: value => URL.canParse(value) && new URL(value).protocol === 'https:'
  },
  // Zero means no experience. Null means the applicant hasn't answered.
  experienceMonths: {
    type: Schema.Types.Int32,
    default: null,
    validate: value => value === null || value >= 0
  },
  skills: {
    type: [profileSkill], required: true, set: requireArray,
    validate: {
      validator(entries) {
        const ids = entries.map(entry => entry?.skillId?._id?.toString());
        return ids.every(Boolean) && new Set(ids).size === ids.length;
      },
      message: 'Provide each skill ID exactly once.'
    }
  },
  qualifications: {
    type: [qualification], required: true, set: requireArray,
    validate: entries => entries.every(Boolean)
  }
}, {
  collection: 'profiles', timestamps: true, versionKey: false,
  toJSON: {
    transform(_doc, data) {
      delete data.email;
      delete data.authProvider;
      delete data.authSubject;
      delete data.passwordHash;
      delete data.authVersion;
      delete data.emailVerificationRequired;
      delete data.emailVerifiedAt;
      return data;
    }
  }
});

profileSchema.index({ authProvider: 1, authSubject: 1 }, { unique: true });

// MongoDB references do not enforce existence. Check all IDs in one query.
profileSchema.pre('save', async function () {
  if (!this.isModified('skills') || !this.skills.length) return;
  const ids = this.skills.map(entry => entry.skillId._id);
  const count = await Skill.countDocuments({ _id: { $in: ids } }).session(this.$session());
  if (count !== ids.length) throw new Error('Profile references an unknown skill.');
});

export default mongoose.model('Profile', profileSchema);
