"""Swipe Reader AI, the pure half: checking each request body and building the prompts.

Twin of frontend/fe-apis/pdf/readerAi.ts: the prompts, limits and error texts must stay byte-identical, so change both
together (backend/tests/reader_ai_test.py runs both and diffs them).

Nothing here is stored: the reader keeps its documents and workbooks on the device, and every call sends what the AI
needs (the passage, or the workbook's parts) with it.

  POST /api/pdf/ai/assist              explain / simplify / summarize / key points / ask, on a passage
  POST /api/pdf/ai/workbook/outline    plan a workbook's chapters from its parts (one call; chapters start pending)
  POST /api/pdf/ai/workbook/section    write ONE chapter from its own material (called on demand, never in a loop)
  POST /api/pdf/ai/workbook/explain    explain one workbook block again
"""

from __future__ import annotations

import re
from typing import Any, Dict, List

from modules.ai_lms import workbook_gen as gen

ASSIST_ACTIONS = ("explain", "simplify", "summarize", "key_points", "ask")

ASSIST_SOURCE_CHARS = 24_000
ASSIST_INPUT_MAX = 200_000
ASSIST_ANSWER_MAX = 8000
QUESTION_MAX = 500
TITLE_MAX = 200
INSTRUCTIONS_MAX = 4000
PARTS_MAX = 400
SOURCE_MAX = 1_000_000
MATERIAL_MAX = 200_000
MAX_TOKENS = {"assist": 2048}


class ReaderAiError(Exception):
    """A request the reader's AI endpoints refuse, with the HTTP status and text to answer with."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
# ASCII whitespace only, so both twins trim exactly the same characters.
_OUTER_SPACE = re.compile(r"\A[ \t\n]+|[ \t\n]+\Z")
_RUNS_OF_SPACE = re.compile(r"[ \t\n]+")
_SECTION_ID = re.compile(r"\A[A-Za-z0-9_-]{1,40}\Z")


def _ascii_trim(value: str) -> str:
    return _OUTER_SPACE.sub("", value)


def clean_text(value: str) -> str:
    """Line endings made "\\n", control characters dropped, outer whitespace trimmed."""
    return _ascii_trim(_CONTROL.sub("", re.sub(r"\r\n?", "\n", value)))


def _body(payload: Any) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        raise ReaderAiError(422, "Send the request as a JSON object.")
    return payload


def _optional_text(payload: Dict[str, Any], key: str, label: str, limit: int) -> str:
    value = payload.get(key)
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ReaderAiError(422, f"{label} must be text.")
    cleaned = clean_text(value)
    if len(cleaned) > limit:
        raise ReaderAiError(422, f"{label} can be at most {limit:,} characters.")
    return cleaned


def _title(payload: Dict[str, Any]) -> str:
    value = payload.get("title")
    if not isinstance(value, str):
        return "Untitled document"
    cleaned = _RUNS_OF_SPACE.sub(" ", clean_text(value))
    return cleaned[:TITLE_MAX] or "Untitled document"


def _is_int(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    return isinstance(value, float) and value.is_integer()


# ── Assist ────────────────────────────────────────────────────────────────────

ASSIST_TASKS = {
    "explain": "Explain this passage clearly: what it says, why it matters, and any terms a newcomer would not know. Use an everyday example if it helps.",
    "simplify": "Rewrite this passage in plain, simple language that a beginner can follow, keeping every important idea. Use short sentences.",
    "summarize": "Summarize this passage in one short paragraph, then list its three to six most important points.",
    "key_points": "List the key points of this passage, one idea per point, each a single sentence. End with any terms worth remembering, each with a one-line definition.",
    "ask": "Answer the reader's question using only this passage. If the passage does not answer it, say so plainly, then give what the passage says that comes closest.",
}


def build_assist_prompt(action: str, doc_title: str, passage: str, was_cut: bool, question: str) -> str:
    note = " (long, so only its beginning is shown)" if was_cut else ""
    asked = f"\nTHE READER'S QUESTION\n{question}\n" if action == "ask" else ""
    return f"""You are a reading assistant. Someone is reading a document and wants help with a passage of it.

DOCUMENT: {doc_title}

THE PASSAGE{note}
\"\"\"
{passage}
\"\"\"
{asked}
YOUR TASK
{ASSIST_TASKS[action]}
Stay faithful to the passage; never add facts it does not support. Write in the passage's language. Use plain text in short paragraphs; a list item starts with "- ". No headings, no tables, no preamble."""


def assist_job(payload: Any) -> Dict[str, Any]:
    """The prompt for POST /api/pdf/ai/assist, from its body (the AI settings ride along and are ignored here)."""
    data = _body(payload)
    action = data.get("action")
    if not isinstance(action, str) or action not in ASSIST_ACTIONS:
        raise ReaderAiError(422, "Action must be one of: explain, simplify, summarize, key_points, ask.")
    raw = data.get("text")
    if not isinstance(raw, str):
        raise ReaderAiError(422, "Text must be text.")
    passage = clean_text(raw)
    if not passage:
        raise ReaderAiError(422, "Select or open some text first.")
    if len(passage) > ASSIST_INPUT_MAX:
        raise ReaderAiError(422, f"Text can be at most {ASSIST_INPUT_MAX:,} characters.")
    question = _optional_text(data, "question", "Question", QUESTION_MAX)
    if action == "ask" and not question:
        raise ReaderAiError(422, "Type a question first.")
    was_cut = len(passage) > ASSIST_SOURCE_CHARS
    shown = _ascii_trim(passage[:ASSIST_SOURCE_CHARS]) if was_cut else passage
    return {
        "prompt": build_assist_prompt(action, _title(data), shown, was_cut, question),
        "max_tokens": MAX_TOKENS["assist"],
    }


def clean_assist_answer(raw: str) -> str:
    """What the reader is shown: the answer trimmed and clipped."""
    cleaned = clean_text(raw or "")
    return _ascii_trim(cleaned[:ASSIST_ANSWER_MAX]) if len(cleaned) > ASSIST_ANSWER_MAX else cleaned


# ── Workbook ──────────────────────────────────────────────────────────────────


def outline_job(payload: Any) -> Dict[str, Any]:
    """POST /api/pdf/ai/workbook/outline: { title, instructions, parts: [str] } (parts from workbook_gen.split_source)."""
    data = _body(payload)
    instructions = _optional_text(data, "instructions", "Instructions", INSTRUCTIONS_MAX)
    raw_parts = data.get("parts")
    if not isinstance(raw_parts, list) or not raw_parts:
        raise ReaderAiError(422, "Send the material as a non-empty list of parts.")
    if len(raw_parts) > PARTS_MAX:
        raise ReaderAiError(422, f"The material can have at most {PARTS_MAX} parts.")
    parts: List[str] = []
    total = 0
    for part in raw_parts:
        if not isinstance(part, str):
            raise ReaderAiError(422, "Every part must be text.")
        cleaned = clean_text(part)
        if not cleaned:
            raise ReaderAiError(422, "A part of the material is empty.")
        total += len(cleaned)
        parts.append(cleaned)
    if total > SOURCE_MAX:
        raise ReaderAiError(422, f"The material can be at most {SOURCE_MAX:,} characters. Choose fewer pages.")
    return {
        "prompt": gen.build_outline_prompt(_title(data), "", instructions, parts),
        "max_tokens": gen.MAX_TOKENS["outline"],
        "part_count": len(parts),
    }


def finish_outline(parsed: Any, part_count: int) -> Dict[str, Any]:
    """The outline the reader keeps: every chapter pending."""
    return gen.normalize_outline(parsed, part_count)


def section_job(payload: Any) -> Dict[str, Any]:
    """POST /api/pdf/ai/workbook/section: { title, instructions, sections: [{title, summary, goals}], index, section_id,
    material } where material is the chapter's own parts (from..to) joined by blank lines."""
    data = _body(payload)
    instructions = _optional_text(data, "instructions", "Instructions", INSTRUCTIONS_MAX)
    raw_sections = data.get("sections")
    if not isinstance(raw_sections, list) or not raw_sections:
        raise ReaderAiError(422, "Send the outline as a non-empty list of chapters.")
    if len(raw_sections) > gen.MAX_SECTIONS:
        raise ReaderAiError(422, f"The outline can have at most {gen.MAX_SECTIONS} chapters.")
    sections: List[Dict[str, Any]] = []
    for i, item in enumerate(raw_sections):
        row = item if isinstance(item, dict) else {}
        sections.append(
            {
                "title": gen.text(row.get("title"), 80) or f"Chapter {i + 1}",
                "summary": gen.text(row.get("summary"), 400),
                "goals": gen.text_list(row.get("goals"), 5, 200),
            }
        )
    index = data.get("index")
    if not _is_int(index) or not 0 <= int(index) < len(sections):
        raise ReaderAiError(422, "Index must be the number of a chapter in the outline.")
    section_id = data.get("section_id")
    if not isinstance(section_id, str) or not _SECTION_ID.match(section_id):
        raise ReaderAiError(422, "Section id must be a short id.")
    raw_material = data.get("material")
    if not isinstance(raw_material, str):
        raise ReaderAiError(422, "Material must be text.")
    material = clean_text(raw_material)
    if not material:
        raise ReaderAiError(422, "This chapter's material is empty.")
    if len(material) > MATERIAL_MAX:
        raise ReaderAiError(422, f"Material can be at most {MATERIAL_MAX:,} characters.")
    shown, was_cut = gen.section_material([material], 1, 1)
    return {
        "prompt": gen.build_section_prompt(_title(data), "", instructions, sections, int(index), shown, was_cut),
        "max_tokens": gen.MAX_TOKENS["section"],
        "section_id": section_id,
    }


def finish_section(parsed: Any, section_id: str) -> List[Dict[str, Any]]:
    return gen.normalize_section(parsed, section_id)


def explain_job(payload: Any) -> Dict[str, Any]:
    """POST /api/pdf/ai/workbook/explain: { title, section_title, block, question }."""
    data = _body(payload)
    block = data.get("block")
    if not isinstance(block, dict) or not isinstance(block.get("type"), str):
        raise ReaderAiError(422, "Send the block to explain.")
    question = _optional_text(data, "question", "Question", QUESTION_MAX)
    section_title = gen.text(data.get("section_title"), 80) if isinstance(data.get("section_title"), str) else ""
    return {
        "prompt": gen.build_explain_prompt(_title(data), section_title, block, question),
        "max_tokens": gen.MAX_TOKENS["explain"],
    }


def finish_explain(raw: Any) -> str:
    return gen.clean_explanation(raw)
