from io import BytesIO
from types import SimpleNamespace

import pytest

import storage


class MemoryGridFS:
    def __init__(self):
        self.files = {}
        self.next_id = 0

    def find(self, query):
        return [file for file in self.files.values() if file.filename == query["filename"]]

    def delete(self, file_id):
        del self.files[file_id]

    def upload_from_stream(self, filename, data, metadata):
        self.next_id += 1
        self.files[self.next_id] = SimpleNamespace(
            _id=self.next_id, filename=filename, metadata=metadata
        )
        self.files[self.next_id].data = data

    def open_download_stream(self, file_id):
        return BytesIO(self.files[file_id].data)


def test_gridfs_put_and_get_round_trip(monkeypatch):
    bucket = MemoryGridFS()
    monkeypatch.setenv("MEDIA_STORAGE_BACKEND", "gridfs")
    monkeypatch.setattr(storage, "_gridfs_bucket", lambda: bucket)

    path = "printora/media/products/test-image.webp"
    assert storage.put_object(path, b"first", "image/webp") == {"path": path}
    storage.put_object(path, b"second", "image/webp")

    assert len(bucket.files) == 1
    assert storage.get_object(path) == (b"second", "image/webp")


def test_gridfs_rejects_path_traversal(monkeypatch):
    monkeypatch.setenv("MEDIA_STORAGE_BACKEND", "gridfs")

    with pytest.raises(storage.StorageError) as error:
        storage.put_object("../outside.webp", b"image", "image/webp")

    assert error.value.status == 400
