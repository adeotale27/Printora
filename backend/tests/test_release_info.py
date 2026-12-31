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
