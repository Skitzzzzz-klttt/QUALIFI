import mongoose from 'mongoose';
import Skill from './Skill.mjs';

const { Schema } = mongoose;
const requiredText = { type: String, required: true, trim: true };

// A single resource may teach several skills for different reasons.
const skillCoverage = new Schema({
  skillId: { type: Schema.Types.ObjectId, ref: Skill.modelName, required: true },
  explanation: requiredText
}, { _id: false });

const courseSchema = new Schema({
  title: requiredText,
  provider: requiredText,
  url: {
    ...requiredText,
    validate: value => URL.canParse(value) && new URL(value).protocol === 'https:'
  },
  resourceType: {
    type: String, required: true,
    enum: ['course', 'tutorial', 'certification', 'guide']
  },
  lastCheckedAt: { type: Date, required: true },
  isActive: { type: Boolean, required: true },
  coverage: {
    type: [skillCoverage],
    required: true,
    set(value) {
      if (!Array.isArray(value)) throw new TypeError('Expected a list of skills.');
      return value;
    },
    validate: {
      validator(entries) {
        const ids = entries.map(entry => entry?.skillId?._id?.toString());
        return ids.length > 0 && ids.every(Boolean) && new Set(ids).size === ids.length;
      },
      message: 'Cover at least one skill and list each skill only once.'
    }
  }
}, { collection: 'courses', timestamps: true, versionKey: false });

courseSchema.index({ url: 1 }, { unique: true });
courseSchema.index({ 'coverage.skillId': 1, isActive: 1 });

courseSchema.pre('save', async function () {
  if (!this.isModified('coverage')) return;
  const ids = this.coverage.map(entry => entry.skillId._id);
  const count = await Skill.countDocuments({ _id: { $in: ids } }).session(this.$session());
  if (count !== ids.length) throw new Error('Course references an unknown skill.');
});

// Keep inactive courses accessible in learning history, but omit them from suggestions.
courseSchema.statics.forSkills = function (skillIds) {
  return this.find({ isActive: true, 'coverage.skillId': { $in: skillIds } });
};

export default mongoose.model('Course', courseSchema);
