import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location("restore_test", Path(__file__).resolve().parents[1] / "scripts" / "restore_test.py")
rt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rt)


def test_newest_object_and_age():
    now = datetime(2026, 12, 9, 12, tzinfo=timezone.utc)
    objs = [
        {"Key": "database/a.dump", "LastModified": now - timedelta(hours=50), "Size": 10},
        {"Key": "database/b.dump", "LastModified": now - timedelta(hours=2), "Size": 10},
    ]
    newest = rt.newest_object(objs)
    assert newest["Key"] == "database/b.dump"
    assert round(rt.age_hours(newest, now)) == 2
    assert rt.newest_object([]) is None


def test_scratch_db_name_is_safe():
    assert rt.safe_db_name("2026-12-09; DROP") == "hmzc_restore_test_20261209drop"
