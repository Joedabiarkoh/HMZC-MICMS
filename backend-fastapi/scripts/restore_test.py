"""Restore drill: prove the newest backup in the bucket can actually be restored.

What it does
  1. Finds the newest database dump (and the newest photos/documents archives) in the
     backup bucket and checks they are recent and not suspiciously small.
  2. Downloads the dump, checks `pg_restore --list` can read it.
  3. Restores it into a throwaway database on a scratch Postgres server.
  4. Checks the key tables exist and hold rows, prints the row counts and the migration
     version, then drops the throwaway database.

It never touches production data: it only reads the bucket and writes to the scratch
server you point it at. Never aim it at the production database server's real database.

Needs
  * pg_restore on PATH (version 16 or newer; Railway runs Postgres 18).
  * A scratch Postgres you can create databases on, e.g. a local Postgres, or a throwaway
    Railway Postgres. Pass its admin URL with --scratch-url or RESTORE_TEST_ADMIN_URL,
    e.g. postgresql://postgres:password@localhost:5432/postgres
  * The bucket settings in the environment (same names as the app uses):
    BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY

Run from backend-fastapi:
    python scripts/restore_test.py --scratch-url postgresql://postgres:pw@localhost:5432/postgres

Exit code 0 = the drill passed, 1 = it did not (the reason is printed).
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Optional

# Tables that must exist after a restore, and that must hold at least one row.
REQUIRED_TABLES = ["users", "certificates", "jobs", "quotations", "invoices", "alembic_version"]
MUST_HAVE_ROWS = ["users", "certificates", "alembic_version"]
MIN_DUMP_BYTES = 20_000  # a real dump of this schema is well above this


def newest_object(objects: Iterable[dict]) -> Optional[dict]:
    """The most recently modified of S3 `Contents` entries (dicts with Key/LastModified/Size)."""
    objects = list(objects)
    return max(objects, key=lambda o: o["LastModified"]) if objects else None


def age_hours(obj: dict, now: Optional[datetime] = None) -> float:
    now = now or datetime.now(timezone.utc)
    return (now - obj["LastModified"]).total_seconds() / 3600


def safe_db_name(stamp: str) -> str:
    return "hmzc_restore_test_" + re.sub(r"[^0-9a-z_]", "", stamp.lower())


def list_prefix(client, bucket: str, prefix: str) -> list[dict]:
    out: list[dict] = []
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        out.extend(page.get("Contents", []))
    return out


def _fail(msg: str) -> int:
    print(f"FAIL: {msg}")
    return 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scratch-url", default=os.environ.get("RESTORE_TEST_ADMIN_URL"), help="admin URL of a scratch Postgres server")
    ap.add_argument("--dump", help="use this local .dump file instead of downloading the newest one")
    ap.add_argument("--max-age-hours", type=float, default=36, help="fail if the newest backup is older than this (default 36)")
    ap.add_argument("--keep", action="store_true", help="do not drop the restored scratch database afterwards")
    args = ap.parse_args()

    if not args.scratch_url:
        return _fail("no scratch server: pass --scratch-url or set RESTORE_TEST_ADMIN_URL")
    if not shutil.which("pg_restore"):
        return _fail("pg_restore is not on PATH (install the PostgreSQL client tools)")

    tmp = Path(tempfile.mkdtemp(prefix="hmzc_restore_"))
    try:
        # ---- 1. find / download the dump ----------------------------------------------
        if args.dump:
            dump = Path(args.dump)
            if not dump.is_file():
                return _fail(f"{dump} does not exist")
            print(f"Using local dump {dump} ({dump.stat().st_size:,} bytes)")
        else:
            needed = ["BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"]
            missing = [n for n in needed if not os.environ.get(n)]
            if missing:
                return _fail("missing bucket settings in the environment: " + ", ".join(missing))
            import boto3
            from botocore.config import Config as BotoConfig

            bucket = os.environ["BACKUP_S3_BUCKET"]
            client = boto3.client(
                "s3",
                endpoint_url=os.environ["BACKUP_S3_ENDPOINT"],
                aws_access_key_id=os.environ["BACKUP_S3_ACCESS_KEY_ID"],
                aws_secret_access_key=os.environ["BACKUP_S3_SECRET_ACCESS_KEY"],
                config=BotoConfig(signature_version="s3v4"),
            )
            problems = 0
            for prefix, label in (("database/", "database dump"), ("photos/", "photos archive"), ("documents/", "documents archive")):
                newest = newest_object(list_prefix(client, bucket, prefix))
                if newest is None:
                    print(f"  {label}: none found" + ("" if prefix != "database/" else "  <-- FAIL"))
                    problems += prefix == "database/"
                    continue
                hrs = age_hours(newest)
                stale = hrs > args.max_age_hours
                print(f"  {label}: {newest['Key']}  {newest['Size']:,} bytes  {hrs:.1f} h old" + ("  <-- STALE" if stale else ""))
                if prefix == "database/":
                    db_obj = newest
                    problems += stale or newest["Size"] < MIN_DUMP_BYTES
            if problems:
                return _fail(f"the newest database dump is missing, older than {args.max_age_hours:g} h, or too small")
            dump = tmp / Path(db_obj["Key"]).name
            print(f"Downloading {db_obj['Key']} ...")
            client.download_file(bucket, db_obj["Key"], str(dump))

        # ---- 2. is it readable? --------------------------------------------------------
        listing = subprocess.run(["pg_restore", "--list", str(dump)], capture_output=True, text=True)
        if listing.returncode != 0:
            return _fail("pg_restore cannot read the dump: " + listing.stderr[:500])
        print(f"Dump is readable ({len(listing.stdout.splitlines())} catalogue entries).")

        # ---- 3. restore into a throwaway database --------------------------------------
        from sqlalchemy import create_engine, text
        from sqlalchemy.engine import make_url

        admin_url = make_url(args.scratch_url)
        name = safe_db_name(datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S"))
        admin = create_engine(admin_url, isolation_level="AUTOCOMMIT")
        with admin.connect() as c:
            c.execute(text(f'CREATE DATABASE "{name}"'))
        scratch_url = admin_url.set(database=name)
        print(f"Restoring into scratch database {name} ...")
        try:
            r = subprocess.run(
                ["pg_restore", "--no-owner", "--no-privileges", "-d", scratch_url.render_as_string(hide_password=False), str(dump)],
                capture_output=True, text=True,
            )
            # pg_restore exits non-zero on harmless warnings (e.g. extensions); the table checks decide.
            if r.returncode != 0:
                print("  pg_restore reported warnings/errors (the checks below decide):")
                print("  " + "\n  ".join(r.stderr.strip().splitlines()[:8]))

            # ---- 4. check the content ---------------------------------------------------
            eng = create_engine(scratch_url)
            failed = False
            with eng.connect() as c:
                existing = {row[0] for row in c.execute(text("select tablename from pg_tables where schemaname='public'"))}
                print("Row counts:")
                for t in REQUIRED_TABLES:
                    if t not in existing:
                        print(f"  {t:<18} MISSING  <-- FAIL")
                        failed = True
                        continue
                    n = c.execute(text(f'select count(*) from "{t}"')).scalar()
                    bad = t in MUST_HAVE_ROWS and n == 0
                    failed = failed or bad
                    print(f"  {t:<18} {n:>8}" + ("  <-- EMPTY, FAIL" if bad else ""))
                if "alembic_version" in existing:
                    print("Migration version:", c.execute(text("select version_num from alembic_version")).scalar())
            eng.dispose()
        finally:
            if args.keep:
                print(f"Kept scratch database {name}.")
            else:
                with admin.connect() as c:
                    c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
                print("Scratch database dropped.")
            admin.dispose()

        if failed:
            return _fail("the restored database is missing tables or data")
        print("PASS: the newest backup restores and contains data. Record it in docs/BACKUP_RESTORE.md.")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
