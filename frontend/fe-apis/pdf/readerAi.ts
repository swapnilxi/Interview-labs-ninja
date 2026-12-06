/**
 * fe-apis/pdf/readerAi.ts
 *
 * Swipe Reader AI, the pure half: checking each request body and building the prompts. Twin of
 * backend/modules/swipe_pdf_reader/reader_ai.py: the prompts, limits and error texts must stay byte-identical, so
 * change both together. No imports besides the workbook generator (itself import-free), so it runs in plain Node.
 *
 * Nothing here is stored: the reader keeps its documents and workbooks on the device, and every call sends what the AI
 * needs (the passage, or the workbook's parts) with it.
 *
 *   POST /api/pdf/ai/assist              explain / simplify / summarize / key points / ask, on a passage
 *   POST /api/pdf/ai/workbook/outline    plan a workbook's chapters from its parts (one call; chapters start pending)
 *   POST /api/pdf/ai/workbook/section    write ONE chapter from its own material (called on demand, never in a loop)
 *   POST /api/pdf/ai/workbook/explain    explain one workbook block again
 */

import * as gen from '../lms/workbookGen';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the AI's JSON, cleaned by workbookGen
type Row = Record<string, any>;

export const ASSIST_ACTIONS = ['explain', 'simplify', 'summarize', 'key_points', 'ask'] as const;
export type AssistAction = (typeof ASSIST_ACTIONS)[number];

export const ASSIST_SOURCE_CHARS = 24_000;
export const ASSIST_INPUT_MAX = 200_000;
export const ASSIST_ANSWER_MAX = 8000;
export const QUESTION_MAX = 500;
export const TITLE_MAX = 200;
export const INSTRUCTIONS_MAX = 4000;
export const PARTS_MAX = 400;
export const SOURCE_MAX = 1_000_000;
export const MATERIAL_MAX = 200_000;
export const MAX_TOKENS = { assist: 2048 } as const;

export class ReaderAiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

// eslint-disable-next-line no-control-regex -- removing control characters is the point
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** ASCII whitespace only, so both twins trim exactly the same characters. */
const OUTER_SPACE = /^[ \t\n]+|[ \t\n]+$/g;
const RUNS_OF_SPACE = /[ \t\n]+/g;
const asciiTrim = (value: string): string => value.replace(OUTER_SPACE, '');
const SECTION_ID = /^[A-Za-z0-9_-]{1,40}$/;

const cpLength = (value: string): number => Array.from(value).length;
const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Line endings made "\n", control characters dropped, outer whitespace trimmed. */
export function cleanText(value: string): string {
  return asciiTrim(value.replace(/\r\n?/g, '\n').replace(CONTROL, ''));
}

function body(payload: unknown): Row {
  if (!isObject(payload)) throw new ReaderAiError(422, 'Send the request as a JSON object.');
  return payload;
}

function optionalText(payload: Row, key: string, label: string, limit: number): string {
  const value = payload[key];
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ReaderAiError(422, `${label} must be text.`);
  const cleaned = cleanText(value);
  if (cpLength(cleaned) > limit) {
    throw new ReaderAiError(
      422,
      `${label} can be at most ${limit.toLocaleString('en-US')} characters.`
    );
  }
  return cleaned;
}

function title(payload: Row): string {
  const value = payload.title;
  if (typeof value !== 'string') return 'Untitled document';
  const cleaned = cleanText(value).replace(RUNS_OF_SPACE, ' ');
  const cut = Array.from(cleaned).slice(0, TITLE_MAX).join('');
  return cut || 'Untitled document';
}

// ── Assist ────────────────────────────────────────────────────────────────────

const ASSIST_TASKS: Record<AssistAction, string> = {
  explain:
    'Explain this passage clearly: what it says, why it matters, and any terms a newcomer would not know. Use an everyday example if it helps.',
  simplify:
    'Rewrite this passage in plain, simple language that a beginner can follow, keeping every important idea. Use short sentences.',
  summarize:
    'Summarize this passage in one short paragraph, then list its three to six most important points.',
  key_points:
    'List the key points of this passage, one idea per point, each a single sentence. End with any terms worth remembering, each with a one-line definition.',
  ask: "Answer the reader's question using only this passage. If the passage does not answer it, say so plainly, then give what the passage says that comes closest.",
};

export function buildAssistPrompt(
  action: AssistAction,
  docTitle: string,
  passage: string,
  wasCut: boolean,
  question: string
): string {
  const note = wasCut ? ' (long, so only its beginning is shown)' : '';
  const asked = action === 'ask' ? `\nTHE READER'S QUESTION\n${question}\n` : '';
  return `You are a reading assistant. Someone is reading a document and wants help with a passage of it.

DOCUMENT: ${docTitle}

THE PASSAGE${note}
"""
${passage}
"""
${asked}
YOUR TASK
${ASSIST_TASKS[action]}
Stay faithful to the passage; never add facts it does not support. Write in the passage's language. Use plain text in short paragraphs; a list item starts with "- ". No headings, no tables, no preamble.`;
}

export interface AssistJob {
  prompt: string;
  max_tokens: number;
}

/** The prompt for POST /api/pdf/ai/assist, from its body (the AI settings ride along and are ignored here). */
export function assistJob(payload: unknown): AssistJob {
  const data = body(payload);
  const action = data.action;
  if (typeof action !== 'string' || !(ASSIST_ACTIONS as readonly string[]).includes(action)) {
    throw new ReaderAiError(
      422,
      'Action must be one of: explain, simplify, summarize, key_points, ask.'
    );
  }
  const raw = data.text;
  if (typeof raw !== 'string') throw new ReaderAiError(422, 'Text must be text.');
  const passage = cleanText(raw);
  if (!passage) throw new ReaderAiError(422, 'Select or open some text first.');
  if (cpLength(passage) > ASSIST_INPUT_MAX) {
    throw new ReaderAiError(
      422,
      `Text can be at most ${ASSIST_INPUT_MAX.toLocaleString('en-US')} characters.`
    );
  }
  const question = optionalText(data, 'question', 'Question', QUESTION_MAX);
  if (action === 'ask' && !question) throw new ReaderAiError(422, 'Type a question first.');
  const chars = Array.from(passage);
  const wasCut = chars.length > ASSIST_SOURCE_CHARS;
  const shown = wasCut ? asciiTrim(chars.slice(0, ASSIST_SOURCE_CHARS).join('')) : passage;
  return {
    prompt: buildAssistPrompt(action as AssistAction, title(data), shown, wasCut, question),
    max_tokens: MAX_TOKENS.assist,
  };
}

/** What the reader is shown: the answer trimmed and clipped. */
export function cleanAssistAnswer(raw: string): string {
  const cleaned = cleanText(raw || '');
  const chars = Array.from(cleaned);
  return chars.length > ASSIST_ANSWER_MAX
    ? asciiTrim(chars.slice(0, ASSIST_ANSWER_MAX).join(''))
    : cleaned;
}

// ── Workbook ──────────────────────────────────────────────────────────────────

export interface OutlineJob {
  prompt: string;
  max_tokens: number;
  part_count: number;
}

/** POST /api/pdf/ai/workbook/outline: { title, instructions, parts: string[] } (parts from workbookGen.splitSource). */
export function outlineJob(payload: unknown): OutlineJob {
  const data = body(payload);
  const instructions = optionalText(data, 'instructions', 'Instructions', INSTRUCTIONS_MAX);
  const rawParts = data.parts;
  if (!Array.isArray(rawParts) || rawParts.length === 0) {
    throw new ReaderAiError(422, 'Send the material as a non-empty list of parts.');
  }
  if (rawParts.length > PARTS_MAX) {
    throw new ReaderAiError(422, `The material can have at most ${PARTS_MAX} parts.`);
  }
  const parts: string[] = [];
  let total = 0;
  for (const part of rawParts) {
    if (typeof part !== 'string') throw new ReaderAiError(422, 'Every part must be text.');
    const cleaned = cleanText(part);
    if (!cleaned) throw new ReaderAiError(422, 'A part of the material is empty.');
    total += cpLength(cleaned);
    parts.push(cleaned);
  }
  if (total > SOURCE_MAX) {
    throw new ReaderAiError(
      422,
      `The material can be at most ${SOURCE_MAX.toLocaleString('en-US')} characters. Choose fewer pages.`
    );
  }
  return {
    prompt: gen.buildOutlinePrompt(title(data), '', instructions, parts),
    max_tokens: gen.MAX_TOKENS.outline,
    part_count: parts.length,
  };
}

/** The outline the reader keeps: every chapter pending. */
export function finishOutline(parsed: unknown, partCount: number): Row {
  return gen.normalizeOutline(parsed, partCount);
}

export interface SectionJob {
  prompt: string;
  max_tokens: number;
  section_id: string;
}

/**
 * POST /api/pdf/ai/workbook/section: { title, instructions, sections: [{title, summary, goals}], index, section_id,
 * material } where material is the chapter's own parts (from..to) joined by blank lines.
 */
export function sectionJob(payload: unknown): SectionJob {
  const data = body(payload);
  const instructions = optionalText(data, 'instructions', 'Instructions', INSTRUCTIONS_MAX);
  const rawSections = data.sections;
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    throw new ReaderAiError(422, 'Send the outline as a non-empty list of chapters.');
  }
  if (rawSections.length > gen.MAX_SECTIONS) {
    throw new ReaderAiError(422, `The outline can have at most ${gen.MAX_SECTIONS} chapters.`);
  }
  const sections: Row[] = rawSections.map((item: unknown, i: number) => {
    const row = isObject(item) ? item : {};
    return {
      title: gen.text(row.title, 80) || `Chapter ${i + 1}`,
      summary: gen.text(row.summary, 400),
      goals: gen.textList(row.goals, 5, 200),
    };
  });
  const index = data.index;
  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= sections.length
  ) {
    throw new ReaderAiError(422, 'Index must be the number of a chapter in the outline.');
  }
  const sectionId = data.section_id;
  if (typeof sectionId !== 'string' || !SECTION_ID.test(sectionId)) {
    throw new ReaderAiError(422, 'Section id must be a short id.');
  }
  const rawMaterial = data.material;
  if (typeof rawMaterial !== 'string') throw new ReaderAiError(422, 'Material must be text.');
  const material = cleanText(rawMaterial);
  if (!material) throw new ReaderAiError(422, "This chapter's material is empty.");
  if (cpLength(material) > MATERIAL_MAX) {
    throw new ReaderAiError(
      422,
      `Material can be at most ${MATERIAL_MAX.toLocaleString('en-US')} characters.`
    );
  }
  const shown = gen.sectionMaterial([material], 1, 1);
  return {
    prompt: gen.buildSectionPrompt(
      title(data),
      '',
      instructions,
      sections,
      index,
      shown.material,
      shown.wasCut
    ),
    max_tokens: gen.MAX_TOKENS.section,
    section_id: sectionId,
  };
}

export function finishSection(parsed: unknown, sectionId: string): Row[] {
  return gen.normalizeSection(parsed, sectionId);
}

/** POST /api/pdf/ai/workbook/explain: { title, section_title, block, question }. */
export function explainJob(payload: unknown): AssistJob {
  const data = body(payload);
  const block = data.block;
  if (!isObject(block) || typeof block.type !== 'string') {
    throw new ReaderAiError(422, 'Send the block to explain.');
  }
  const question = optionalText(data, 'question', 'Question', QUESTION_MAX);
  const sectionTitle =
    typeof data.section_title === 'string' ? gen.text(data.section_title, 80) : '';
  return {
    prompt: gen.buildExplainPrompt(title(data), sectionTitle, block, question),
    max_tokens: gen.MAX_TOKENS.explain,
  };
}

export function finishExplain(raw: unknown): string {
  return gen.cleanExplanation(raw);
}
