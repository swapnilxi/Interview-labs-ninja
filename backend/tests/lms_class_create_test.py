"""Create-class validation, slug and retry twin check (standalone, like the other backend/tests scripts).

    cd backend && python3 tests/lms_class_create_test.py      (needs Node 22.18+ on PATH for the twin half)

1. Runs the same request bodies through modules/ai_lms/class_fields.py and frontend/fe-apis/lms/classFields.ts and
   diffs the answers (clean values or field errors, texts included).
2. Runs the same names through class_slug() (db.py) and classSlug() (classFields.ts) and diffs the slugs.
3. On a COPY of the real database (never the live file): a retried create with the same request_id returns the first
   class, the same id from another owner or a new id makes a new class, duplicate and non-Latin names get distinct
   valid slugs, and the request id never appears in a response.
Exits non-zero if any check fails.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
FIELDS_TS = REPO / "frontend" / "fe-apis" / "lms" / "classFields.ts"
sys.path.insert(0, str(ROOT))

scratch = Path(tempfile.mkdtemp(prefix="lms-class-create-"))
DB = scratch / "lab_ninja.sqlite3"
shutil.copy(ROOT / "data" / "lab_ninja.sqlite3", DB)
os.environ["LABNINJA_TEST_DB_PATH"] = str(DB)
os.environ["LMS_CLASSES_DIR"] = str(scratch / "classes")

from modules.ai_lms import db as lms_db  # noqa: E402
from modules.ai_lms.class_fields import validate_create_class  # noqa: E402

failures: list[str] = []


def check(ok: bool, label: str) -> None:
    if not ok:
        failures.append(label)


LONG = "x" * 121
BODIES = [
    {"name": "Distributed systems"},
    {"name": "  Padded  ", "description": "  d  ", "ai_context": "\tctx\n"},
    {"name": ""},
    {"name": "   "},
    {"name": "　﻿"},
    {"name": "\x1c"},  # str.strip() removes it, JavaScript's trim() does not: both validators must keep it
    {},
    {"name": None},
    {"name": 42},
    {"name": True},
    {"name": ["a"]},
    {"name": "x" * 120},
    {"name": LONG},
    {"name": "\U0001F600" * 120},  # 120 characters, 240 UTF-16 units
    {"name": "\U0001F600" * 121},
    {"name": "ok", "description": "d" * 1000},
    {"name": "ok", "description": "d" * 1001},
    {"name": "ok", "ai_context": "a" * 3000},
    {"name": "ok", "ai_context": "a" * 3001},
    {"name": "ok", "description": 5},
    {"name": "ok", "ai_context": {"a": 1}},
    {"name": "ok", "icon": "SparklesIcon", "accent_color": "#123456"},
    {"name": "ok", "icon": "i" * 65},
    {"name": "ok", "accent_color": 7},
    {"name": "ok", "description": None, "ai_context": None, "icon": None, "accent_color": None},
    {"name": "ok", "request_id": "abcdefgh"},
    {"name": "ok", "request_id": "abc"},
    {"name": "ok", "request_id": "abcdefgh\n"},
    {"name": "ok", "request_id": "a" * 65},
    {"name": "ok", "request_id": "has space1"},
    {"name": "ok", "request_id": 12345678},
    {"name": "ok", "request_id": ""},
    {"name": "ok", "request_id": "6f1c2a9e-1b2c-4d3e-8f90-123456789abc"},
    {"name": LONG, "description": 3, "request_id": "x"},
    [],
    "name",
    None,
]

NAMES = [
    "Distributed Systems & Cloud",
    "Café Résumé",
    "Ünïcödé Straße",
    "数学",
    "!!!",
    "   ",
    "C++ / Rust",
    "node.js",
    "a_b-c d",
    "ﬁne ligature",
    "Ελληνικά and English",
    "--x--",
    "tab\there",
    "emoji \U0001F600 class",
    "\x1cseparator",
    "x" * 120,
]

node_src = f"""
const m = await import({json.dumps(FIELDS_TS.as_uri())});
const input = JSON.parse(await new Promise((r) => {{ let d = ''; process.stdin.on('data', (c) => d += c); process.stdin.on('end', () => r(d)); }}));
const out = {{
  bodies: input.bodies.map((b) => m.validateCreateClass(b)),
  slugs: input.names.map((n) => m.classSlug(n, 'class-abc')),
}};
process.stdout.write(JSON.stringify(out));
"""
proc = subprocess.run(
    ["node", "--input-type=module", "-e", node_src],
    input=json.dumps({"bodies": BODIES, "names": NAMES}),
    capture_output=True,
    text=True,
)
if proc.returncode != 0:
    print(proc.stderr)
    sys.exit("Node could not run classFields.ts (needs Node 22.18+).")
ts = json.loads(proc.stdout)

# 1. Validation twin
for body, ts_answer in zip(BODIES, ts["bodies"]):
    clean, errors = validate_create_class(body)
    py_answer = [clean, errors]
    check(py_answer == ts_answer, f"validation differs for {body!r}: py={py_answer} ts={ts_answer}")

# Spot checks on the rules themselves
check(validate_create_class({"name": "   "})[1] == {"name": "Enter a class name."}, "blank name refused")
check("name" in validate_create_class({"name": LONG})[1], "121-char name refused")
check(validate_create_class({"name": "\U0001F600" * 120})[0] is not None, "120 emoji (240 UTF-16 units) accepted")
check(validate_create_class({"name": " a "})[0]["name"] == "a", "name trimmed")
multi = validate_create_class({"name": LONG, "description": 3, "request_id": "x"})[1]
check(list(multi) == ["name", "description", "request_id"], f"errors keep field order: {list(multi)}")

# 2. Slug twin
for name, ts_slug in zip(NAMES, ts["slugs"]):
    py_slug = lms_db.class_slug(name, "class-abc")
    check(py_slug == ts_slug, f"slug differs for {name!r}: py={py_slug!r} ts={ts_slug!r}")
    check(bool(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", py_slug)), f"slug not URL-safe for {name!r}: {py_slug!r}")
check(lms_db.class_slug("Café Résumé", "f") == "cafe-resume", "accents fold")
check(lms_db.class_slug("数学", "class-abc") == "class-abc", "non-Latin name falls back to the id")
check(lms_db.class_slug("node.js", "f") == "nodejs", "punctuation inside a word dropped, as before")

# 3. Creating classes on the DB copy
try:
    lms_db.init_lms_db()  # the real migration: adds create_request_id and its index to the copy
except ModuleNotFoundError as exc:  # init_lms_db imports FastAPI (question_topics_api); plain python3 may lack it
    print(f"note: init_lms_db unavailable ({exc}); applying only the create_request_id migration")
    import sqlite3

    with sqlite3.connect(DB) as conn:
        cols = [r[1] for r in conn.execute("PRAGMA table_info(lms_classes)")]
        if "create_request_id" not in cols:
            conn.execute("ALTER TABLE lms_classes ADD COLUMN create_request_id TEXT")
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_lms_classes_create_request "
            "ON lms_classes(owner_id, create_request_id) WHERE create_request_id IS NOT NULL"
        )
OWNER, OTHER = 900101, 900102
a = lms_db.create_class("Retry test", owner_id=OWNER, request_id="req-00000001")
b = lms_db.create_class("Retry test (changed)", owner_id=OWNER, request_id="req-00000001")
check(a["id"] == b["id"] and b["name"] == "Retry test", "retry with the same request_id returns the first class")
c = lms_db.create_class("Retry test", owner_id=OTHER, request_id="req-00000001")
check(c["id"] != a["id"], "same request_id from another owner makes its own class")
d = lms_db.create_class("Retry test", owner_id=OWNER, request_id="req-00000002")
e = lms_db.create_class("Retry test", owner_id=OWNER)
f = lms_db.create_class("Retry test", owner_id=OWNER)
slugs = [x["slug"] for x in (a, c, d, e, f)]
check(len(set(slugs)) == 5, f"duplicate names get distinct slugs: {slugs}")
check(slugs[0] == "retry-test" and slugs[1] == "retry-test-1", f"duplicate suffixes: {slugs}")
g = lms_db.create_class("数学", owner_id=OWNER)
check(g["slug"] == g["id"], f"non-Latin name: slug is the class id ({g['slug']} vs {g['id']})")
check(lms_db.get_class_by_id_or_slug(g["slug"])["id"] == g["id"], "non-Latin class opens by its slug")
check(all("create_request_id" not in x for x in (a, b, c, g)), "request id never returned")
check(all("create_request_id" not in x for x in lms_db.get_all_classes()), "request id not in the class list")

shutil.rmtree(scratch, ignore_errors=True)
if failures:
    print(f"FAILED {len(failures)} check(s):")
    for item in failures:
        print("  -", item)
    sys.exit(1)
print(f"OK: {len(BODIES)} bodies and {len(NAMES)} names identical in both twins; retry and slug rules hold.")
