import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { MAX_PDF_BYTES } from '../models/Document.mjs';
import { uploadDocument, listDocuments, readDocument, updateDocument, downloadDocument, deleteDocument } from '../controllers/documents.mjs';

const parse = multer({
  storage: multer.memoryStorage(), preservePath: true, defParamCharset: 'utf8',
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 1, parts: 2, fieldNameSize: 32, fieldSize: 32, fieldNestingDepth: 0 }
}).single('file');

function receivePdf(req, res, next) {
  if (!req.is('multipart/form-data')) return res.status(415).json({ error: 'Send a multipart form with kind and file.' });
  if (Object.keys(req.query).length) return res.status(400).json({ error: 'Unexpected query parameters' });
  parse(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'PDF exceeds 5 MiB.' });
    res.status(400).json({ error: 'Send one kind and one PDF in the file field.' });
  });
}

export function documentRoutes() {
  const router = Router();
  const limit = rateLimit({
    windowMs: 60_000, limit: 30, keyGenerator: req => String(req.profile._id),
    message: { error: 'Too many uploads. Try again in a minute.' }
  });
  router.use((req, res, next) => {
    if (mongoose.connection.readyState !== 1 || !req.app.locals.privateFiles) {
      return res.status(503).json({ error: 'Document service unavailable' });
    }
    next();
  });
  router.param('id', (req, res, next, id) => {
    if (!mongoose.isObjectIdOrHexString(id) || Object.keys(req.query).length) {
      return res.status(400).json({ error: 'Provide only the document ID.' });
    }
    next();
  });
  router.post('/', limit, receivePdf, uploadDocument);
  router.get('/', listDocuments);
  router.get('/:id', readDocument);
  router.get('/:id/download', downloadDocument);
  router.patch('/:id', updateDocument);
  router.delete('/:id', deleteDocument);
  return router;
}
