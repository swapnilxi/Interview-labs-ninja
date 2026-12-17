"""Export a Neon snapshot or stage an additive merge into a SQLite copy."""

from __future__ import annotations

import json
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from neon_sqlite import argument_parser, backup_path, neon_store, run, verified_sqlite, write_snapshot
from reconcile_sqlite import reconcile


def main() -> int:
    parser = argument_parser(__doc__)
    parser.add_argument("--out", type=Path, help="New SQLite file (defaults to a timestamped backup)")
    parser.add_argument("--merge-into", type=Path, metavar="SQLITE",
                        help="Use an existing SQLite file as a base and stage missing rows in --out")
    args = parser.parse_args()
    if args.merge_into and not args.out:
        parser.error("--merge-into requires --out for the new candidate")
    output = args.out or backup_path(args.db, "neon")
    if output.exists():
        raise FileExistsError(f"Output already exists at {output}. Pick a new file.")

    snapshot = neon_store().fetch(args.db)
    if snapshot is None:
        raise ValueError(f"Neon has no snapshot named {args.db}.")
    data, version = snapshot
    with TemporaryDirectory(prefix="neon-to-sqlite-") as folder:
        source = Path(folder) / "snapshot.sqlite3"
        write_snapshot(source, data)
        with closing(verified_sqlite(source)):
            pass
        if args.merge_into:
            output.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            report, staged = reconcile(source, args.merge_into, output)
            print(json.dumps({"staged": staged, "tables": report}, indent=2))
            if not staged:
                return 2
        else:
            write_snapshot(output, data)
    print(f"Wrote {output}")
    print(f"Neon version: {version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(run(main))
