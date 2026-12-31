import asyncio
from pathlib import Path
from types import SimpleNamespace

from routers import admin_ops


def test_release_info_uses_deployment_metadata(monkeypatch, tmp_path):
    (tmp_path / "VERSION").write_text("1.2.3", encoding="utf-8")
    monkeypatch.setattr(admin_ops, "ROOT", str(tmp_path))
    monkeypatch.setenv("GIT_COMMIT_SHA", "a" * 40)
    monkeypatch.setenv("RELEASE_DATE", "2026-12-31T02:00:00Z")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setattr(admin_ops, "_git", lambda *args: "commit message")

    assert admin_ops.release_info() == {
        "version": "1.2.3",
        "commit_sha": "a" * 40,
        "commit_date": "2026-12-31T02:00:00Z",
        "commit_message": "commit message",
        "environment": "test",
    }


def test_release_info_uses_git_fallback_and_unknown_defaults(monkeypatch, tmp_path):
    monkeypatch.setattr(admin_ops, "ROOT", str(tmp_path))
    monkeypatch.delenv("GIT_COMMIT_SHA", raising=False)
    monkeypatch.delenv("RELEASE_DATE", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.setattr(admin_ops, "_git", lambda *args: {
        ("rev-parse", "HEAD"): "b" * 40,
        ("log", "-1", "--format=%cI"): "2026-12-30T12:00:00Z",
        ("log", "-1", "--format=%s"): "Git fallback",
    }.get(args, ""))

    assert admin_ops.release_info() == {
        "version": "unknown",
        "commit_sha": "b" * 40,
        "commit_date": "2026-12-30T12:00:00Z",
        "commit_message": "Git fallback",
        "environment": "unknown",
    }


def test_release_info_uses_deploy_file_when_git_metadata_is_unavailable(monkeypatch, tmp_path):
    (tmp_path / "VERSION").write_text("0.2.0", encoding="utf-8")
    (tmp_path / ".release").write_text(
        "RELEASE_VERSION=0.2.0\n"
        f"GIT_COMMIT_SHA={'c' * 40}\n"
        "RELEASE_DATE=2026-12-31T02:00:00Z\n"
        "RELEASE_COMMIT_MESSAGE=Deploy metadata fallback\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(admin_ops, "ROOT", str(tmp_path))
    for key in ("GIT_COMMIT_SHA", "RELEASE_DATE", "RELEASE_COMMIT_MESSAGE", "RELEASE_VERSION"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr(admin_ops, "_git", lambda *args: "")

    assert admin_ops.release_info() == {
        "version": "0.2.0",
        "commit_sha": "c" * 40,
        "commit_date": "2026-12-31T02:00:00Z",
        "commit_message": "Deploy metadata fallback",
        "environment": "unknown",
    }


def test_releases_falls_back_to_deployed_commit_and_reads_root_changelog(monkeypatch, tmp_path):
    (tmp_path / "CHANGELOG.md").write_text("# Changelog\nCurrent release notes\n", encoding="utf-8")
    (tmp_path / "VERSION").write_text("0.2.0", encoding="utf-8")
    (tmp_path / ".release").write_text(
        f"GIT_COMMIT_SHA={'d' * 40}\n"
        "RELEASE_DATE=2026-12-31T02:00:00Z\n"
        "RELEASE_COMMIT_MESSAGE=Current release\n",
        encoding="utf-8",
    )

    class EmptyCursor:
        def sort(self, *_args):
            return self

        def limit(self, *_args):
            return self

        async def to_list(self, _length):
            return []

    monkeypatch.setattr(admin_ops, "ROOT", str(tmp_path))
    monkeypatch.setattr(admin_ops, "db", SimpleNamespace(
        deployments=SimpleNamespace(find=lambda *_args: EmptyCursor()),
    ))
    for key in ("GIT_COMMIT_SHA", "RELEASE_DATE", "RELEASE_COMMIT_MESSAGE", "RELEASE_VERSION"):
        monkeypatch.delenv(key, raising=False)
    for key in ("VERCEL", "VERCEL_ENV", "VERCEL_DEPLOYMENT_ID", "VERCEL_GIT_COMMIT_SHA", "VERCEL_GIT_COMMIT_MESSAGE"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr(admin_ops, "_git", lambda *_args: "")

    result = asyncio.run(admin_ops.releases())

    assert result["changelog"] == "# Changelog\nCurrent release notes\n"
    assert result["commits"] == [["d" * 12, "2026-12-31T02:00:00Z", "Current release"]]


def test_releases_records_vercel_production_deployment_once(monkeypatch, tmp_path):
    class EmptyCursor:
        def sort(self, *_args):
            return self

        def limit(self, *_args):
            return self

        async def to_list(self, _length):
            return []

    updates = []

    async def update_one(query, update, upsert):
        updates.append((query, update, upsert))

    (tmp_path / "VERSION").write_text("0.2.0", encoding="utf-8")
    (tmp_path / "CHANGELOG.md").write_text("# Changelog\n", encoding="utf-8")
    monkeypatch.setattr(admin_ops, "ROOT", str(tmp_path))
    monkeypatch.setattr(admin_ops, "db", SimpleNamespace(
        deployments=SimpleNamespace(
            find=lambda *_args: EmptyCursor(),
            update_one=update_one,
        ),
    ))
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("VERCEL_DEPLOYMENT_ID", "dpl-current")
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", "e" * 40)
    monkeypatch.setenv("VERCEL_GIT_COMMIT_MESSAGE", "Vercel deploy")
    monkeypatch.delenv("GIT_COMMIT_SHA", raising=False)
    monkeypatch.delenv("RELEASE_COMMIT_MESSAGE", raising=False)
    monkeypatch.setattr(admin_ops, "_git", lambda *_args: "")

    result = asyncio.run(admin_ops.releases())

    assert result["current"]["commit_sha"] == "e" * 40
    assert result["current"]["commit_message"] == "Vercel deploy"
    assert updates[0][0] == {"_id": "vercel:dpl-current"}
    assert updates[0][1]["$setOnInsert"]["notes"].startswith("First observed")
    assert updates[0][2] is True


def test_vercel_release_assets_match_repository_assets():
    repo_root = Path(__file__).resolve().parents[2]
    backend_root = repo_root / "backend"
    assert (backend_root / "VERSION").read_text(encoding="utf-8") == (repo_root / "VERSION").read_text(encoding="utf-8")
    assert (backend_root / "CHANGELOG.md").read_text(encoding="utf-8") == (repo_root / "CHANGELOG.md").read_text(encoding="utf-8")
