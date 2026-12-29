"""Unit tests for the pure pricing engine (money in integer minor units)."""
from datetime import datetime, timedelta, timezone

from services.pricing import apply_rounding, campaign_status, convert, price_product

NOW = datetime(2026, 6, 1, 12, tzinfo=timezone.utc)
RATES = {"INR": 1.0, "USD": 0.012, "EUR": 0.011, "GBP": 0.0095, "JPY": 1.8}
D0 = {"type": "none", "value": 0}


def prod(**kw):
    base = {"id": "p1", "category_id": "c1", "base_price_minor": 249900, "base_currency": "INR", "discount": D0, "campaign_eligible": True}
    return base | kw


def price(p, cur="INR", camps=(), **kw):
    return price_product(p, currency=cur, rates=RATES, campaigns=list(camps), now=NOW, **kw)


def test_inr_base_price():
    r = price(prod())
    assert r["amount_minor"] == 249900 and r["formatted"] == "₹2,499" and r["pricing_kind"] == "base" and not r["is_discounted"]


def test_percentage_discount():
    r = price(prod(discount={"type": "percentage", "value": 20}))
    assert r["amount_minor"] == 199920 and r["original_minor"] == 249900 and r["savings_percent"] == 20


def test_fixed_discount_and_sale_price():
    assert price(prod(discount={"type": "fixed", "value": 50000}))["amount_minor"] == 199900
    assert price(prod(discount={"type": "sale_price", "value": 150000}))["amount_minor"] == 150000


def test_discount_never_negative():
    assert price(prod(discount={"type": "fixed", "value": 10**9}))["amount_minor"] == 0


def test_compare_at_shows_original():
    r = price(prod(compare_at_minor=299900))
    assert r["original_minor"] == 299900 and r["savings_minor"] == 50000


def test_scheduled_discount_not_yet_active_and_expired():
    future = prod(discount={"type": "percentage", "value": 10, "starts_at": NOW + timedelta(hours=1)})
    expired = prod(discount={"type": "percentage", "value": 10, "ends_at": NOW - timedelta(seconds=1)})
    active = prod(discount={"type": "percentage", "value": 10, "starts_at": NOW - timedelta(hours=1), "ends_at": NOW + timedelta(hours=1)})
    assert not price(future)["is_discounted"]
    assert not price(expired)["is_discounted"]
    assert price(active)["is_discounted"]


def test_paused_discount():
    assert not price(prod(discount={"type": "percentage", "value": 10, "paused": True}))["is_discounted"]


def camp(**kw):
    return {"id": "c", "name": "Summer", "starts_at": NOW - timedelta(days=1), "ends_at": NOW + timedelta(days=1),
            "scope": "all", "discount_type": "percentage", "discount_value": 30} | kw


def test_campaign_applies_and_no_double_discount():
    p = prod(discount={"type": "percentage", "value": 10})
    r = price(p, camps=[camp()])
    assert r["savings_percent"] == 30 and r["discount_source"] == "campaign"  # larger wins, never 10% + 30%
    stacked = price(p, camps=[camp()], allow_stacking=True)
    assert stacked["amount_minor"] == 249900 - 24990 - 74970


def test_campaign_scope_exclusions_and_eligibility():
    assert not price(prod(), camps=[camp(excluded_product_ids=["p1"])])["is_discounted"]
    assert not price(prod(campaign_eligible=False), camps=[camp()])["is_discounted"]
    assert price(prod(), camps=[camp(scope="categories", category_ids=["c1"])])["is_discounted"]
    assert not price(prod(), camps=[camp(scope="products", product_ids=["other"])])["is_discounted"]


def test_campaign_status_transitions():
    c = camp(starts_at=NOW + timedelta(hours=1), ends_at=NOW + timedelta(hours=2))
    assert campaign_status(c, NOW) == "scheduled"
    assert campaign_status(c, NOW + timedelta(hours=1, minutes=1)) == "active"
    assert campaign_status(c, NOW + timedelta(hours=3)) == "ended"
    assert campaign_status(c | {"paused": True}, NOW) == "paused"


def test_currency_conversion():
    r = price(prod(), "USD")
    assert r["pricing_kind"] == "converted" and r["currency"] == "USD" and r["amount_minor"] == 2999  # 2499 * 0.012 = 29.988
    assert convert(100, "INR", "JPY", RATES) == 2  # JPY has 0 decimals: 1 INR -> 1.8 -> 2


def test_conversion_of_discounted_price_converts_once():
    r = price(prod(discount={"type": "percentage", "value": 50}), "USD")
    assert r["amount_minor"] == 1499 and r["original_minor"] == 2999


def test_regional_fixed_price_takes_precedence():
    p = prod(regional_prices=[{"currency": "USD", "price_minor": 3500}])
    r = price(p, "USD")
    assert r["pricing_kind"] == "regional" and r["amount_minor"] == 3500


def test_regional_sale_price():
    p = prod(regional_prices=[{"currency": "USD", "price_minor": 3500, "sale_price_minor": 2900}])
    r = price(p, "USD")
    assert r["amount_minor"] == 2900 and r["original_minor"] == 3500 and r["discount_source"] == "regional_sale"


def test_regional_price_with_percentage_discount():
    p = prod(discount={"type": "percentage", "value": 20}, regional_prices=[{"currency": "USD", "price_minor": 3500}])
    assert price(p, "USD")["amount_minor"] == 2800


def test_rate_outage_falls_back_to_base_currency():
    r = price_product(prod(), currency="GBP", rates={"INR": 1.0}, campaigns=[], now=NOW)
    assert r["currency"] == "INR" and r["fallback"] and r["amount_minor"] == 249900
    assert "nan" not in r["formatted"].lower()


def test_rounding_modes():
    assert apply_rounding(2999, "USD", {"mode": "none"}) == 2999
    assert apply_rounding(2949, "USD", {"mode": "whole"}) == 2900
    assert apply_rounding(2901, "USD", {"mode": "ninety_nine"}) == 2999
    assert apply_rounding(2740, "USD", {"mode": "custom", "step": 5}) == 2500
    assert price(prod(), "USD", rounding={"mode": "whole"})["amount_minor"] == 3000


def test_variant_price():
    p = prod(variants=[{"id": "v1", "name": "Large", "price_minor": 299900}])
    assert price_product(p, currency="INR", rates=RATES, campaigns=[], now=NOW, variant=p["variants"][0])["amount_minor"] == 299900


def test_variant_scoped_discount():
    p = prod(discount={"type": "percentage", "value": 10, "variant_ids": ["v1"]}, variants=[{"id": "v1", "name": "L"}, {"id": "v2", "name": "S"}])
    assert price_product(p, currency="INR", rates=RATES, campaigns=[], now=NOW, variant=p["variants"][0])["is_discounted"]
    assert not price_product(p, currency="INR", rates=RATES, campaigns=[], now=NOW, variant=p["variants"][1])["is_discounted"]
