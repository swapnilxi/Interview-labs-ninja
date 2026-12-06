/**
 * fe-apis/pdf/index.ts
 *
 * Barrel export for the pdf module (the Swipe Reader's cloud library and its AI) — import everything from 'fe-apis/pdf'.
 */

export { handleListDocuments } from './documents';
export { handleGetDocumentById, handleDeleteDocumentById } from './documentById';
export { handleUploadPdf } from './upload';
export { handleImportDocument } from './importDoc';
export { handleReaderAi } from './aiHandlers';
