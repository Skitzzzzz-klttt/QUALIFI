import Document from '../models/Document.mjs';
import { readablePdf } from '../services/pdfCheck.mjs';
import { indexGuard } from './indexes.mjs';
import { pagination } from './pagination.mjs';

const ensureIndexes = indexGuard(Document);
const kinds = Document.schema.path('kind').enumValues;
const fields = '_id kind originalName mimeType sizeBytes createdAt updatedAt';
const ownerFilter = req => ({ profileId: req.profile._id, _id: req.params.id });
const missing = res => res.status(404).json({ error: 'Document not found' });

function validName(value) {
  return typeof value === 'string' && value === value.trim() && value.length <= 180
    && /^[^<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+\.pdf$/i.test(value);
}

export async function uploadDocument(req, res) {
  const file = req.file;
  const kind = req.body?.kind;
  if (!file || !kinds.includes(kind) || Object.keys(req.body).length !== 1) {
    return res.status(400).json({ error: 'Select a resume, portfolio or certificate and attach one PDF.' });
  }
  if (!validName(file.originalname) || file.mimetype !== 'application/pdf') {
    return res.status(415).json({ error: 'Use a PDF with a simple .pdf filename up to 180 characters.' });
  }
  if (!await readablePdf(file.buffer)) {
    return res.status(422).json({ error: 'Choose a readable, unencrypted PDF with at least one page and no active content.' });
  }

  const { privateFiles } = req.app.locals;
  const record = Document.prepareForProfile(req.profile._id, {
    kind, originalName: file.originalname, mimeType: 'application/pdf', sizeBytes: file.buffer.length
  });
  await ensureIndexes();
  await privateFiles.write(record.storageKey, file.buffer);
  try {
    await record.save();
  } catch (error) {
    await privateFiles.remove(record.storageKey);
    throw error;
  }
  const { _id, originalName, mimeType, sizeBytes, createdAt, updatedAt } = record;
  res.status(201).json({ document: { _id, kind, originalName, mimeType, sizeBytes, createdAt, updatedAt } });
}

export async function listDocuments(req, res) {
  const query = req.query;
  const paging = pagination(query);
  if (paging.error || Object.keys(query).some(key => !['kind', 'page', 'limit'].includes(key))
    || (query.kind !== undefined && !kinds.includes(query.kind))) {
    return res.status(400).json({ error: 'Use a valid kind, page and limit.' });
  }
  const find = Document.forProfile(req.profile._id);
  if (query.kind) find.where('kind').equals(query.kind);
  const documents = await find.select(fields).skip(paging.skip).limit(paging.limit + 1).lean();
  const hasMore = documents.length > paging.limit;
  if (hasMore) documents.pop();
  res.json({ documents, hasMore });
}

export async function readDocument(req, res) {
  const document = await Document.findOne(ownerFilter(req)).select(fields).lean();
  if (!document) return missing(res);
  res.json({ document });
}

export async function updateDocument(req, res) {
  const body = req.body;
  if (!body || !Object.keys(body).length || Object.keys(body).some(key => !['kind', 'originalName'].includes(key))
    || (Object.hasOwn(body, 'kind') && !kinds.includes(body.kind))
    || (Object.hasOwn(body, 'originalName') && !validName(body.originalName))) {
    return res.status(400).json({ error: 'Change only the category or PDF filename.' });
  }
  const document = await Document.findOneAndUpdate(ownerFilter(req), { $set: body },
    { returnDocument: 'after', runValidators: true }).select(fields).lean();
  if (!document) return missing(res);
  res.json({ document });
}

export async function downloadDocument(req, res) {
  const record = await Document.forDownload(req.profile._id, req.params.id);
  if (!record) return missing(res);
  const bytes = await req.app.locals.privateFiles.read(record);
  if (!bytes) return missing(res);
  res.attachment(record.originalName).type('application/pdf').send(bytes);
}

export async function deleteDocument(req, res) {
  const record = await Document.forDownload(req.profile._id, req.params.id);
  if (!record) return missing(res);
  // Leave metadata available for retry if storage refuses removal.
  await req.app.locals.privateFiles.remove(record.storageKey);
  const result = await Document.deleteOne(ownerFilter(req));
  if (!result.deletedCount) return missing(res);
  res.sendStatus(204);
}
