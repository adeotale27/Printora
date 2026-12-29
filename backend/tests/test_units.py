import io
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi import HTTPException
from PIL import Image

from core.util import plain, reject_operators
from services.media import _process
from services.whatsapp import build_message, build_url


def test_whatsapp_message_is_url_encoded():
    text = build_message(brand="Printora", product_name="Twist Vase & Co", sku="PR-1", quantity=2, variant=None,
                         options={"colour": "Ivory"}, price_text="₹2,499", coupon="SAVE10", message="Hi #1?", reference="PR-ABC")
    url = build_url("+91 98765 43210", text)
    assert url.startswith("https://wa.me/919876543210?text=")
    assert " " not in url and "&Co" not in url and "#" not in url
    assert parse_qs(urlparse(url).query)["text"][0] == text
    assert "subject to confirmation" in text


def test_whatsapp_url_requires_number():
    assert build_url("", "hi") is None


def _img(fmt="PNG"):
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (200, 190, 180)).save(buf, fmt)
    return buf.getvalue()


def test_valid_image_processed_to_webp():
    out = _process(_img())
    assert out["width"] == 40 and out["large"][:4] == b"RIFF"


def test_fake_image_rejected():
    with pytest.raises(HTTPException) as e:
        _process(b"<?php echo 'not an image'; ?>")
    assert e.value.status_code == 415


def test_unsupported_format_rejected():
    with pytest.raises(HTTPException):
        _process(_img("GIF"))


def test_nosql_operator_rejected():
    with pytest.raises(HTTPException):
        reject_operators({"hero": {"$where": "1"}})
    with pytest.raises(HTTPException):
        reject_operators({"a.b": 1})


def test_plain_strips_html():
    assert plain("<script>alert(1)</script>Hello <b>there</b>") == "alert(1)Hello there"
