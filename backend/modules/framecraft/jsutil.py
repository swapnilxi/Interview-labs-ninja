"""JavaScript semantics the Framecraft twin needs to match `fe-apis/framecraft/server/*.js` exactly.

String limits there count UTF-16 code units (`.length`, `.slice`), `trim()` uses the JS whitespace set,
`JSON.stringify` drops undefined keys and prints whole floats as integers, and truthiness differs from
Python's (an empty list is truthy). Prompts are built from these, so the two servers must agree.
"""

from __future__ import annotations

import json
import math
import unicodedata
from datetime import datetime, timezone
from typing import Any

# A value JSON.stringify leaves out (JS `undefined`). `None` stays JSON null.
UNDEFINED: Any = type("Undefined", (), {"__repr__": lambda self: "undefined", "__bool__": lambda self: False})()

JS_SPACE = set("\t\n\v\f\r       　﻿") | {chr(c) for c in range(0x2000, 0x200B)}


def is_space(char: str) -> bool:
    return char in JS_SPACE


def trim(value: str) -> str:
    start, end = 0, len(value)
    while start < end and value[start] in JS_SPACE:
        start += 1
    while end > start and value[end - 1] in JS_SPACE:
        end -= 1
    return value[start:end]


def len16(value: str) -> int:
    """`string.length` in JS (UTF-16 code units)."""
    return sum(2 if ord(char) > 0xFFFF else 1 for char in value)


def slice16(value: str, limit: int) -> str:
    """`string.slice(0, limit)` in JS. An astral character cut in half is dropped (JS would keep half of it)."""
    if len(value) * 2 <= limit:
        return value
    out, used = [], 0
    for char in value:
        size = 2 if ord(char) > 0xFFFF else 1
        if used + size > limit:
            break
        out.append(char)
        used += size
    return "".join(out)


def chunks16(value: str, size: int) -> list[str]:
    """`value.match(/[\\s\\S]{1,size}/g) || []`."""
    out, current, used = [], [], 0
    for char in value:
        width = 2 if ord(char) > 0xFFFF else 1
        if used + width > size and current:
            out.append("".join(current))
            current, used = [], 0
        current.append(char)
        used += width
    if current:
        out.append("".join(current))
    return out


def clean(value: Any, limit: int = 1200) -> str:
    """workspace.js `clean`: trim, then slice by UTF-16 units; non-strings become ''."""
    return slice16(trim(value), limit) if isinstance(value, str) else ""


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def is_finite(value: Any) -> bool:
    """`Number.isFinite`."""
    return is_number(value) and math.isfinite(value)


def is_integer(value: Any) -> bool:
    """`Number.isInteger`."""
    return is_finite(value) and float(value).is_integer()


def number(value: Any) -> float:
    """`Number(value)` for the types JSON can carry."""
    if value is None:
        return 0.0
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if is_number(value):
        return float(value)
    if isinstance(value, str):
        text = trim(value)
        if not text:
            return 0.0
        try:
            if text.lower().startswith(("0x", "0o", "0b")):
                return float(int(text, 0))
            if text in ("Infinity", "+Infinity", "-Infinity"):
                return float(text.replace("Infinity", "inf"))
            if any(c in text.lower() for c in ("inf", "nan", "_")):
                return math.nan
            return float(text)
        except ValueError:
            return math.nan
    return math.nan


def truthy(value: Any) -> bool:
    """JS truthiness."""
    if value is None or value is UNDEFINED:
        return False
    if isinstance(value, bool):
        return value
    if is_number(value):
        return value != 0 and not math.isnan(value)
    if isinstance(value, str):
        return value != ""
    return True


def includes_number(options: tuple, value: Any) -> bool:
    """`[15,30,60].includes(value)`: same number, no type coercion."""
    return is_number(value) and value in options


def get(obj: Any, key: str) -> Any:
    """`obj?.[key]` for JSON values: missing keys and non-objects give UNDEFINED."""
    if isinstance(obj, dict):
        return obj.get(key, UNDEFINED)
    return UNDEFINED


def present(value: Any) -> bool:
    """Not null/undefined (the `??` test)."""
    return value is not None and value is not UNDEFINED


def _prepare(value: Any) -> Any:
    if value is UNDEFINED:
        return UNDEFINED
    if isinstance(value, float):
        if not math.isfinite(value):
            return None
        if value.is_integer() and abs(value) < 1e21:
            return int(value)
        return value
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            item = _prepare(item)
            if item is not UNDEFINED:
                out[key] = item
        return out
    if isinstance(value, (list, tuple)):
        return [None if (item := _prepare(element)) is UNDEFINED else item for element in value]
    return value


def stringify(value: Any) -> str:
    """`JSON.stringify(value)`."""
    return json.dumps(_prepare(value), ensure_ascii=False, separators=(",", ":"))


def iso_now() -> str:
    """`new Date().toISOString()`."""
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def word_set(value: Any) -> set[str]:
    """`new Set(clean(value,16000).toLowerCase().match(/[\\p{L}\\p{M}\\p{N}]{3,}/gu) || [])`."""
    text = clean(value, 16000).lower()
    words: set[str] = set()
    run: list[str] = []
    for char in text + " ":
        if unicodedata.category(char)[0] in "LMN":
            run.append(char)
            continue
        if len(run) >= 3:
            words.add("".join(run))
        run = []
    return words


def relevance(value: Any, query: set[str]) -> int:
    return sum(1 for word in word_set(value) if word in query)
