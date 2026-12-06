"""Swipe Reader twins: reader_ai.py <-> fe-apis/pdf/readerAi.ts and cloud_import.py <-> fe-apis/pdf/importDoc.ts.

Runs the same request bodies through both and diffs what they build: the prompts (byte for byte), the limits and the
error texts. Needs Node 22.18+ (it runs the TypeScript directly). From backend/:

    python3 tests/reader_ai_test.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
FRONTEND = BACKEND.parent / "frontend"
sys.path.insert(0, str(BACKEND))

from modules.swipe_pdf_reader import reader_ai  # noqa: E402
from modules.swipe_pdf_reader.cloud_import import ImportError_, normalize_import  # noqa: E402

LONG = "Paragraph one about habits.\n\n" * 2000
BLOCK = {"id": "s1-b1", "type": "reading", "title": "Habits", "body": "Small steps add up.\n\nKeep going."}
OUTLINE = [{"title": "Start", "summary": "Why", "goals": ["Name a habit"]}, {"title": "Keep", "goals": "x"}]

CASES = [
    ("assist", {"action": "explain", "title": "  My   doc\n", "text": "Some text.\r\nMore."}),
    ("assist", {"action": "ask", "title": "Doc", "text": "Some text.", "question": "Why?"}),
    ("assist", {"action": "ask", "title": "Doc", "text": "Some text."}),
    ("assist", {"action": "summarize", "text": LONG}),
    ("assist", {"action": "simplify", "text": "  \n "}),
    ("assist", {"action": "key_points", "text": "x" * 200_001}),
    ("assist", {"action": "nope", "text": "x"}),
    ("assist", {"action": "explain", "text": 5}),
    ("assist", [1]),
    ("assist", {"action": "explain", "text": "ok", "question": "q" * 501}),
    ("assist", {"action": "key_points", "text": "Café 中文 \U0001f600 text\x07", "title": 7}),
    ("outline", {"title": "Book", "instructions": "More quizzes, please.", "parts": ["Part one.", "Part two."]}),
    ("outline", {"title": "Book", "parts": []}),
    ("outline", {"title": "Book", "parts": ["ok", " "]}),
    ("outline", {"title": "Book", "parts": ["ok", 3]}),
    ("outline", {"title": "Book", "parts": ["p"] * 401}),
    ("outline", {"title": "Book", "parts": ["x" * 600_000, "y" * 400_001]}),
    ("outline", {"title": "Book", "instructions": "i" * 4001, "parts": ["a"]}),
    ("section", {"title": "Book", "sections": OUTLINE, "index": 1, "section_id": "s2", "material": "Text."}),
    ("section", {"title": "Book", "instructions": "Exam prep", "sections": OUTLINE, "index": 0, "section_id": "s1", "material": "z" * 30_000}),
    ("section", {"title": "Book", "sections": OUTLINE, "index": 2, "section_id": "s1", "material": "a"}),
    ("section", {"title": "Book", "sections": OUTLINE, "index": 0, "section_id": "bad id!", "material": "a"}),
    ("section", {"title": "Book", "sections": OUTLINE, "index": 0, "section_id": "s1", "material": ""}),
    ("section", {"title": "Book", "sections": [], "index": 0, "section_id": "s1", "material": "a"}),
    ("explain", {"title": "Book", "section_title": "Start", "block": BLOCK, "question": "Example?"}),
    ("explain", {"title": "Book", "block": BLOCK}),
    ("explain", {"title": "Book", "block": "x"}),
    ("answer", {"raw": "  Answer\r\n\n- point \x01 "}),
    ("answer", {"raw": "a" * 9000}),
    ("import", {"name": " Notes.md ", "format": "md", "extractedText": "Hi", "rawContent": "# Hi", "chunks": [{"title": "Hi", "content": "Hi", "pageNumber": 3}]}),
    ("import", {"name": "Book.pdf", "format": "pdf", "totalPages": 2, "extractedText": "a", "chunks": [{"title": "t" * 300, "content": "a", "pageNumber": 2}, {"title": "", "content": "b", "pageNumber": 9}]}),
    ("import", {"name": "Book.pdf", "format": "pdf", "extractedText": "a", "chunks": [{"title": "a", "content": "a"}]}),
    ("import", {"name": "x", "format": "exe", "extractedText": "a", "chunks": []}),
    ("import", {"name": "\x01 ", "format": "txt", "extractedText": "a", "chunks": [{"title": "a", "content": "a"}]}),
    ("import", {"name": "x", "format": "txt", "extractedText": "a", "chunks": []}),
    ("import", {"name": "x", "format": "txt", "extractedText": "a", "chunks": [{"title": "a"}]}),
    ("import", {"name": "x", "format": "txt", "extractedText": "a", "chunks": [{"title": "a", "content": "c" * 20_001}]}),
    ("import", {"name": "x", "format": "html", "extractedText": "a", "rawContent": 5, "chunks": [{"title": "a", "content": "a"}]}),
]


def run_python(kind: str, body):
    try:
        if kind == "assist":
            return {"ok": reader_ai.assist_job(body)}
        if kind == "outline":
            return {"ok": reader_ai.outline_job(body)}
        if kind == "section":
            return {"ok": reader_ai.section_job(body)}
        if kind == "explain":
            return {"ok": reader_ai.explain_job(body)}
        if kind == "answer":
            return {"ok": reader_ai.clean_assist_answer(body["raw"])}
        if kind == "import":
            return {"ok": normalize_import(body)}
    except (reader_ai.ReaderAiError, ImportError_) as err:
        return {"error": [err.status_code, err.detail]}
    raise AssertionError(kind)


NODE_SCRIPT = r"""
import { registerHooks } from 'node:module';
// The app imports without extensions (Next resolves them); add ".ts" for plain Node. importDoc's Next.js imports
// are stubbed: only its pure normalizeImport is checked here.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'next/server' || spec.endsWith('/_shared/db') || spec === './documentById' || spec === './schema') {
      return { url: 'data:text/javascript,export const NextResponse={};export const getSQLiteDatabase=()=>null;export const ensurePdfTables=()=>{};export const handleGetDocumentById=()=>null;', shortCircuit: true };
    }
    try { return next(spec, ctx); } catch (err) { if (spec.startsWith('.')) return next(spec + '.ts', ctx); throw err; }
  },
});
const ai = await import('./fe-apis/pdf/readerAi.ts');
const { normalizeImport, ImportError } = await import('./fe-apis/pdf/importDoc.ts');
const cases = JSON.parse(await new Promise((r) => { let s = ''; process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => r(s)); }));
const out = cases.map(([kind, body]) => {
  try {
    if (kind === 'assist') return { ok: ai.assistJob(body) };
    if (kind === 'outline') return { ok: ai.outlineJob(body) };
    if (kind === 'section') return { ok: ai.sectionJob(body) };
    if (kind === 'explain') return { ok: ai.explainJob(body) };
    if (kind === 'answer') return { ok: ai.cleanAssistAnswer(body.raw) };
    if (kind === 'import') return { ok: normalizeImport(body) };
  } catch (err) {
    if (err instanceof ai.ReaderAiError) return { error: [err.status, err.detail] };
    if (err instanceof ImportError) return { error: [err.status, err.message] };
    throw err;
  }
});
process.stdout.write(JSON.stringify(out));
"""


def main() -> int:
    script = FRONTEND / ".reader-ai-twin-check.mts"
    script.write_text(NODE_SCRIPT)
    try:
        proc = subprocess.run(
            ["node", "--no-warnings", str(script)],
            input=json.dumps(CASES),
            capture_output=True,
            text=True,
            cwd=FRONTEND,
        )
    finally:
        script.unlink(missing_ok=True)
    if proc.returncode != 0:
        print(proc.stderr)
        return 1
    ts_results = json.loads(proc.stdout)
    failures = 0
    for (kind, body), ts in zip(CASES, ts_results):
        py = json.loads(json.dumps(run_python(kind, body)))
        if py != ts:
            failures += 1
            print(f"MISMATCH {kind}: {json.dumps(body)[:120]}")
            print("  python:", json.dumps(py)[:400])
            print("  ts:    ", json.dumps(ts)[:400])
    print(f"{len(CASES) - failures}/{len(CASES)} cases match")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
