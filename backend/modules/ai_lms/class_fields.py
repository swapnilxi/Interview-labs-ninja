"""Validation of a "create class" request body (POST /api/lms/classes).

Twin of frontend/fe-apis/lms/classFields.ts: same fields, limits, order and texts, so both servers answer a bad
request identically. Check with `python3 backend/tests/lms_class_create_test.py`.

Text fields are trimmed before they are checked. Lengths count characters (code points), not bytes or UTF-16 units.
A failure is returned as `field_errors` ({field: message}) plus the first message as `detail`, so an older client that
only reads `detail` still shows something useful.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Optional, Tuple

NAME_MAX = 120
DESCRIPTION_MAX = 1000
AI_CONTEXT_MAX = 3000
ICON_MAX = 64
ACCENT_MAX = 32

REQUEST_ID_RE = re.compile(r"[A-Za-z0-9_-]{8,64}")  # used with fullmatch (a "$" would accept a trailing newline)

# Whitespace trimmed from text fields: spelled out because str.strip() and JavaScript's trim() disagree on a few
# characters (U+001C-U+001F, U+FEFF). Same class in classFields.ts.
_WS = "[ \\t\\n\\r\\f\\v\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]"
_TRIM_RE = re.compile(f"^{_WS}+|{_WS}+$")


def _trim(text: str) -> str:
    return _TRIM_RE.sub("", text)


# (field, label used in messages, limit, limit as written in messages)
_OPTIONAL_TEXT = (
    ("description", "The description", DESCRIPTION_MAX, "1,000"),
    ("ai_context", "The AI guidance", AI_CONTEXT_MAX, "3,000"),
    ("icon", "The icon", ICON_MAX, "64"),
    ("accent_color", "The accent colour", ACCENT_MAX, "32"),
)


def validate_create_class(body: Any) -> Tuple[Optional[Dict[str, Any]], Dict[str, str]]:
    """Return (clean values, {}) or (None, field errors)."""
    if not isinstance(body, dict):
        return None, {"body": "Send the class as a JSON object."}

    errors: Dict[str, str] = {}
    clean: Dict[str, Any] = {}

    name = body.get("name")
    if name is None or (isinstance(name, str) and not _trim(name)):
        errors["name"] = "Enter a class name."
    elif not isinstance(name, str):
        errors["name"] = "The class name must be text."
    elif len(_trim(name)) > NAME_MAX:
        errors["name"] = f"Keep the class name to {NAME_MAX} characters or fewer."
    else:
        clean["name"] = _trim(name)

    for field, label, limit, limit_text in _OPTIONAL_TEXT:
        value = body.get(field)
        if value is None:
            clean[field] = ""
        elif not isinstance(value, str):
            errors[field] = f"{label} must be text."
        elif len(_trim(value)) > limit:
            errors[field] = f"Keep {label[0].lower() + label[1:]} to {limit_text} characters or fewer."
        else:
            clean[field] = _trim(value)

    request_id = body.get("request_id")
    if request_id is None or request_id == "":
        clean["request_id"] = None
    elif not isinstance(request_id, str) or not REQUEST_ID_RE.fullmatch(request_id):
        errors["request_id"] = "request_id must be 8 to 64 letters, digits, - or _."
    else:
        clean["request_id"] = request_id

    if errors:
        return None, errors
    return clean, {}
