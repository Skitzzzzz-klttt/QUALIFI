import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { profileOwned, requireId } from './shared/profileOwned.mjs';

const { Schema } = mongoose;
export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const documentSchema = new Schema({
  kind: { type: String, enum: ['resume', 'portfolio', 'certificate'], required: true },
  originalName: { type: String, trim: true, required: true, match: /^[^/\\\x00-\x1f]+\.pdf$/i },
  storageKey: {
    type: String, required: true, immutable: true, select: false,
    validate: key => key.split('/').every(part => /^[A-Za-z0-9._-]+$/.test(part) && part !== '.' && part !== '..')
  },
  mimeType: { type: String, enum: ['application/pdf'], required: true },
  sizeBytes: {
    type: Schema.Types.Int32, required: true,
    validate: size => size >= 1 && size <= MAX_PDF_BYTES
  }
}, {
  collection: 'documents', timestamps: true, versionKey: false,
  toJSON: { transform(_doc, data) { delete data.storageKey; return data; } }
});

documentSchema.plugin(profileOwned);
documentSchema.index({ storageKey: 1 }, { unique: true });

// The upload service must check the actual bytes before using this metadata.
documentSchema.statics.prepareForProfile = function (profileId, { kind, originalName, mimeType, sizeBytes }) {
  return new this({
    profileId: requireId(profileId), kind, originalName, mimeType, sizeBytes,
    storageKey: 'documents/' + randomUUID() + '.pdf'
  });
};

documentSchema.statics.forDownload = function (profileId, documentId) {
  return this.findOne({ profileId: requireId(profileId), _id: requireId(documentId) }).select('+storageKey');
};

export default mongoose.model('Document', documentSchema);
