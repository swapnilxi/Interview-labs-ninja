/**
 * fe-apis/pdf/aiHandlers.ts
 *
 * The Next.js handlers of the Swipe Reader AI endpoints (twin of the "Reader AI" block in
 * backend/modules/swipe_pdf_reader/router.py). The checks and prompts are readerAi.ts; this file only reads the body,
 * calls the AI with the settings riding along, and answers. Nothing touches the database, so no Neon wrapper.
 */

import { NextResponse } from 'next/server';
import { aiSettings } from '../todo/_shared';
import { callAIText } from '../ai';
import { extractJsonObjectLenient } from '../ai/utils';
import { GenerationError } from '../lms/workbookGen';
import {
  ReaderAiError,
  assistJob,
  cleanAssistAnswer,
  explainJob,
  finishExplain,
  finishOutline,
  finishSection,
  outlineJob,
  sectionJob,
} from './readerAi';

/** Per provider request: a chapter is a long answer (router.py's _READER_AI_TIMEOUT_S). */
const AI_TIMEOUT_MS = 240_000;

async function callAi(
  prompt: string,
  maxTokens: number,
  body: Record<string, unknown>
): Promise<string> {
  let raw: string;
  try {
    raw = await callAIText(prompt, aiSettings(body), AI_TIMEOUT_MS, maxTokens);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('No API key configured')) throw new ReaderAiError(400, message);
    throw new ReaderAiError(502, `The AI call failed: ${message}`);
  }
  if (!(raw || '').trim())
    throw new ReaderAiError(502, 'The AI returned an empty answer. Try again.');
  return raw;
}

async function run(path: string, body: Record<string, unknown>): Promise<unknown> {
  switch (path) {
    case 'assist': {
      const job = assistJob(body);
      return { text: cleanAssistAnswer(await callAi(job.prompt, job.max_tokens, body)) };
    }
    case 'workbook/outline': {
      const job = outlineJob(body);
      const parsed = extractJsonObjectLenient(await callAi(job.prompt, job.max_tokens, body));
      return { content: finishOutline(parsed, job.part_count) };
    }
    case 'workbook/section': {
      const job = sectionJob(body);
      const parsed = extractJsonObjectLenient(await callAi(job.prompt, job.max_tokens, body));
      return { blocks: finishSection(parsed, job.section_id) };
    }
    case 'workbook/explain': {
      const job = explainJob(body);
      return { text: finishExplain(await callAi(job.prompt, job.max_tokens, body)) };
    }
    default:
      throw new ReaderAiError(404, 'Not found.');
  }
}

export async function handleReaderAi(request: Request, path: string): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: 'Send the request as a JSON object.' }, { status: 422 });
  }
  try {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new ReaderAiError(422, 'Send the request as a JSON object.');
    }
    return NextResponse.json(await run(path, body as Record<string, unknown>));
  } catch (err) {
    if (err instanceof ReaderAiError || err instanceof GenerationError) {
      return NextResponse.json({ detail: err.detail }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'The AI request failed.';
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
