import mongoose from 'mongoose';

const normalize = label => label.trim().toLowerCase();

const skillSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  aliases: {
    type: [{ type: String, trim: true, required: true }],
    default: [],
    required: true,
    castNonArrays: false,
    validate: {
      validator(aliases) {
        const labels = [this.name, ...aliases].filter(Boolean).map(normalize);
        return labels.length === new Set(labels).size;
      },
      message: 'Each alias must be distinct from the skill name and other aliases.'
    }
  }
}, { collection: 'skills', timestamps: true, versionKey: false });

skillSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

// Build this once per catalogue so every spelling resolves to one skill ID.
skillSchema.statics.buildLookup = function (skills) {
  const ids = new Map();
  for (const skill of skills) {
    for (const label of [skill.name, ...skill.aliases]) {
      const key = normalize(label);
      if (ids.has(key)) throw new Error('Ambiguous skill label: ' + label);
      ids.set(key, skill._id);
    }
  }
  return label => ids.get(normalize(label)) ?? null;
};

export default mongoose.model('Skill', skillSchema);
