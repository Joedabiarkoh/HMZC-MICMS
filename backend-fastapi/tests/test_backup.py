"""run_backup archives photos AND invoice/PO attachments + supplier forms."""
import tarfile

from app.core import backup
from app.core.config import settings


class _FakeS3:
    def __init__(self):
        self.uploads = {}

    def upload_file(self, path, bucket, key):
        self.uploads[key] = path
        with open(path, "rb") as f:
            self.blob = getattr(self, "blob", {})
            self.blob[key] = f.read()

    def get_paginator(self, _):
        class P:
            def paginate(self, **_kw):
                return []
        return P()


def test_backup_includes_documents_archive(tmp_path, monkeypatch):
    att, sup, photos = tmp_path / "att", tmp_path / "sup", tmp_path / "ph"
    for d in (att, sup, photos):
        d.mkdir()
    (att / "a.pdf").write_bytes(b"x")
    (sup / "b.docx").write_bytes(b"y")
    monkeypatch.setattr(settings, "ATTACHMENTS_DIR", str(att))
    monkeypatch.setattr(settings, "SUPPLIER_BOARDING_DIR", str(sup))
    monkeypatch.setattr(backup, "PHOTOS_DIR", photos)
    monkeypatch.setattr(backup, "is_backup_configured", lambda: True)
    fake = _FakeS3()
    monkeypatch.setattr(backup, "_s3_client", lambda: fake)

    class Done:  # pg_dump stand-in that writes a >1000 byte dump
        returncode, stderr = 0, ""

    def fake_run(cmd, **_kw):
        open(cmd[cmd.index("-f") + 1], "wb").write(b"0" * 2000)
        return Done()

    monkeypatch.setattr(backup.subprocess, "run", fake_run)
    monkeypatch.setattr(settings, "BACKUP_S3_BUCKET", "b")

    result = backup.run_backup()
    assert result["documents"]["ok"] and "key" in result["documents"]
    key = result["documents"]["key"]
    assert key.startswith("documents/")
    import io
    with tarfile.open(fileobj=io.BytesIO(fake.blob[key]), mode="r:gz") as tar:
        names = tar.getnames()
    assert "attachments/a.pdf" in names and "supplier_boarding/b.docx" in names
