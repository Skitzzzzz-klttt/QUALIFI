import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';

// Parse off the request thread. Structural validation is not a malware scan.
if (!isMainThread && workerData?.pdf) {
  const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib');
  try {
    const pdf = await PDFDocument.load(workerData.pdf, { throwOnInvalidObject: true, updateMetadata: false });
    const names = ['JavaScript', 'JS', 'EmbeddedFiles', 'OpenAction', 'AA', 'Launch'].map(key => PDFName.of(key));
    const active = pdf.context.enumerateIndirectObjects().some(([, obj]) =>
      obj instanceof PDFDict && names.some(key => obj.has(key)));
    parentPort.postMessage(!active && pdf.getPageCount() > 0);
  } catch {
    parentPort.postMessage(false);
  }
}

export async function readablePdf(bytes) {
  if (!/^%PDF-(1\.[0-7]|2\.0)\s/.test(bytes.subarray(0, 12).toString('latin1'))
    || !/startxref\s+\d+\s+%%EOF\s*$/.test(bytes.subarray(-1024).toString('latin1'))) return false;
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { pdf: bytes }, resourceLimits: { maxOldGenerationSizeMb: 96 }
  });
  const timer = setTimeout(() => worker.terminate(), 5000);
  try {
    return await new Promise(resolve => {
      worker.once('message', resolve);
      worker.once('error', () => resolve(false));
      worker.once('exit', () => resolve(false));
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
