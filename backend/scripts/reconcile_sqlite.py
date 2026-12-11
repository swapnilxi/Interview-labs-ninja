"""Stage a missing-row import from one SQLite snapshot into another.

The inputs are opened read-only. The output is created only if every proposed
insert can be validated and the destination's pre-existing rows are unchanged.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

AUTH_TABLES = {"users", "user_permissions", "access_requests"}
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


def quote(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def tables(db: sqlite3.Connection) -> list[str]:
    return [row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name"
    )]


def columns(db: sqlite3.Connection, table: str) -> tuple[list[str], list[str]]:
    info = db.execute(f"PRAGMA table_info({quote(table)})").fetchall()
    return [row[1] for row in info], [row[1] for row in sorted(info, key=lambda row: row[5]) if row[5]]


def same_identity(table: str, key: tuple, incoming: dict, current: dict) -> bool:
    if table == "users":
        return incoming["email"].strip().casefold() == current["email"].strip().casefold()
    if table == "verify_companies":
        return bool(incoming.get("slug") and incoming["slug"] == current.get("slug"))
    if table == "user_profile":
        # Its primary key is the account ID. Check account identity separately in users.
        return True
    if any(incoming.get(name) != current.get(name) for name in ("user_id", "owner_id", "slug")):
        return False
    if any(isinstance(value, str) and UUID.fullmatch(value) for value in key):
        return True
    created_at = incoming.get("created_at")
    return bool(created_at and created_at == current.get("created_at"))


def foreign_key_issues(db: sqlite3.Connection) -> set[tuple]:
    return set(db.execute("PRAGMA foreign_key_check"))


def reconcile(source: Path, target: Path, output: Path, review_auth: bool = False) -> tuple[dict, bool]:
    os.umask(0o077)
    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as incoming, \
         closing(sqlite3.connect(target.resolve().as_uri() + "?mode=ro", uri=True)) as current, \
         closing(sqlite3.connect(":memory:")) as staged:
        current.backup(staged)
        staged.execute("PRAGMA foreign_keys = OFF")
        baseline_issues = foreign_key_issues(current)
        for db in (incoming, current):
            if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("A source or destination snapshot failed SQLite quick_check.")
            db.row_factory = sqlite3.Row
        target_tables = set(tables(current))
        report: dict[str, dict] = {}
        pending: list[tuple[str, list[str], list[tuple]]] = []

        with staged:
            for table in tables(incoming):
                source_columns, source_keys = columns(incoming, table)
                name = quote(table)
                source_rows = list(incoming.execute(f"SELECT * FROM {name}"))
                if not source_rows:
                    continue
                if table not in target_tables:
                    report[table] = {"blocked_schema": len(source_rows)}
                    continue
                target_columns, keys = columns(current, table)
                if not keys or keys != source_keys:
                    # A keyless singleton (legacy user_settings) needs an explicit identity rule.
                    stats = {"blocked_identity": len(source_rows)}
                    if len(source_rows) == 1 and source_columns == target_columns:
                        existing = [tuple(row) for row in current.execute(f"SELECT * FROM {name}")]
                        if existing == [tuple(source_rows[0])]:
                            continue
                    report[table] = stats
                    continue

                rows_by_key = {
                    tuple(row[k] for k in keys): dict(row)
                    for row in current.execute(f"SELECT * FROM {name}")
                }
                matched_differences = ambiguous = blocked_schema = blocked_auth = 0
                inserts = []
                shared = [col for col in source_columns if col in target_columns]
                dropped = set(source_columns) - set(shared)
                for row in source_rows:
                    values = dict(row)
                    key = tuple(values[k] for k in keys)
                    if any(value is None for value in key):
                        ambiguous += 1
                        continue
                    prior = rows_by_key.get(key)
                    if prior is not None:
                        if any(values[col] != prior[col] for col in shared):
                            matched_differences += 1
                            if not same_identity(table, key, values, prior):
                                ambiguous += 1
                        continue
                    if table in AUTH_TABLES and not review_auth:
                        blocked_auth += 1
                    elif any(values[col] is not None for col in dropped):
                        blocked_schema += 1
                    else:
                        inserts.append(tuple(values[col] for col in shared))

                if inserts:
                    pending.append((table, shared, inserts))
                stats = {
                    "missing": len(inserts), "changed_existing": matched_differences,
                    "blocked_identity": ambiguous, "blocked_schema": blocked_schema, "blocked_auth": blocked_auth,
                }
                if any(stats.values()):
                    report[table] = {key: count for key, count in stats.items() if count}

            blocked = any(
                key.startswith("blocked_") for changes in report.values() for key in changes
            )
            if blocked:
                return report, False

            for table, shared, inserts in pending:
                names = ", ".join(map(quote, shared))
                params = ", ".join("?" for _ in shared)
                try:
                    before = staged.total_changes
                    staged.executemany(f"INSERT INTO {quote(table)} ({names}) VALUES ({params})", inserts)
                    if staged.total_changes - before != len(inserts):
                        raise sqlite3.IntegrityError("A destination trigger changed other rows.")
                except sqlite3.IntegrityError:
                    report[table]["blocked_constraint"] = 1
                    return report, False

            regressions = foreign_key_issues(staged) - baseline_issues
            if regressions:
                report["_verification"] = {"new_foreign_key_issues": len(regressions)}
                return report, False
            if staged.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                report["_verification"] = {"integrity_check_failed": 1}
                return report, False

        # Exclusive creation avoids replacing an input or an earlier reviewed candidate.
        output.touch(mode=0o600, exist_ok=False)
        try:
            with closing(sqlite3.connect(output)) as destination:
                staged.backup(destination)
        except BaseException:
            output.unlink()
            raise
        return report, True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--include-reviewed-auth", action="store_true",
                        help="Include account and permission rows whose identities and access have been reviewed.")
    args = parser.parse_args()
    try:
        report, staged = reconcile(args.source, args.target, args.output, args.include_reviewed_auth)
    except (ValueError, OSError, sqlite3.Error) as error:
        # Never print a constraint's row values or database contents.
        print(f"Could not stage the merge ({type(error).__name__}).", file=sys.stderr)
        return 1
    print(json.dumps({"staged": staged, "tables": report}, indent=2))
    return 0 if staged else 2


if __name__ == "__main__":
    sys.exit(main())
