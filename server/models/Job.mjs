import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import Skill from './Skill.mjs';

const { Schema } = mongoose;
const requiredText = { type: String, required: true, trim: true };

const salary = new Schema({
  minimum: { type: Schema.Types.Decimal128, required: true },
  maximum: { type: Schema.Types.Decimal128, required: true },
  currency: { ...requiredText, uppercase: true, match: /^[A-Z]{3}$/ },
  period: { type: String, required: true, enum: ['hour', 'month', 'year'] }
}, { _id: false });

salary.pre('validate', function () {
  if (this.minimum == null || this.maximum == null) return;
  // Keep Decimal128 precision even when two amounts differ by a fraction of a cent.
  const low = new Decimal(this.minimum.toString());
  const high = new Decimal(this.maximum.toString());
  if (!low.isFinite() || low.lt(0)) this.invalidate('minimum', 'Invalid minimum salary.');
  if (!high.isFinite() || high.lt(low)) this.invalidate('maximum', 'Invalid maximum salary.');
});

const skillRequirement = new Schema({
  skillId: { type: Schema.Types.ObjectId, ref: Skill.modelName, required: true },
  isMandatory: { type: Boolean, required: true },
  // Null means the applicant only needs to list the skill.
  minimumLevel: {
    type: Schema.Types.Int32, default: null,
    validate: value => value === null || [1, 2, 3].includes(value)
  }
}, { _id: false });

const formalRequirement = new Schema({
  kind: { type: String, required: true, enum: ['degree', 'certification'] },
  title: requiredText,
  isMandatory: { type: Boolean, required: true }
}, { _id: false });

function requireArray(value) {
  if (!Array.isArray(value)) throw new TypeError('Expected an array.');
  return value;
}

const jobSchema = new Schema({
  title: requiredText,
  company: requiredText,
  description: requiredText,
  industry: requiredText,
  location: requiredText,
  workMode: { type: String, enum: ['onsite', 'hybrid', 'remote'] },
  applicationUrl: {
    ...requiredText,
    validate: value => URL.canParse(value) && new URL(value).protocol === 'https:'
  },
  status: { type: String, required: true, enum: ['draft', 'published', 'closed'], default: 'draft' },
  publishedAt: { type: Date, required() { return this.status === 'published'; } },
  expiresAt: Date,
  salary: { type: salary, validate: value => value !== null },
  requirements: {
    type: [skillRequirement], required: true, set: requireArray,
    validate: {
      validator(entries) {
        const ids = entries.map(entry => entry?.skillId?._id?.toString());
        return ids.every(Boolean) && new Set(ids).size === ids.length;
      },
      message: 'Each skill must appear only once per job.'
    }
  },
  minimumExperienceMonths: {
    type: Schema.Types.Int32, default: null,
    validate: value => value === null || value >= 0
  },
  formalRequirements: {
    type: [formalRequirement], required: true, set: requireArray,
    validate: entries => entries.every(Boolean)
  }
}, { collection: 'jobs', timestamps: true, versionKey: false });

jobSchema.pre('validate', function () {
  if (this.publishedAt && this.expiresAt && this.expiresAt <= this.publishedAt) {
    this.invalidate('expiresAt', 'Expiry must be after publication.');
  }
});

jobSchema.pre('save', async function () {
  if (!this.isModified('requirements') || !this.requirements.length) return;
  const ids = this.requirements.map(entry => entry.skillId._id);
  const count = await Skill.countDocuments({ _id: { $in: ids } }).session(this.$session());
  if (count !== ids.length) throw new Error('Job references an unknown skill.');
});

// Public searches opt in to this filter. Saved jobs can still link to closed listings.
jobSchema.query.live = function (now = new Date()) {
  return this.and([{
    status: 'published',
    publishedAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }]
  }]);
};

export default mongoose.model('Job', jobSchema);
