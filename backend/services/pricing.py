"""Pure pricing engine. All money is integer minor units (paise, cents). No I/O here.

Order of precedence: regional fixed price > automatic conversion from the product's base price.
Discounts: product discount and campaign discount never stack unless allow_stacking is set;
when they compete the larger saving wins (single discount source per price)."""
import math
from datetime import datetime, timezone

CURRENCIES = {
    "INR": ("₹", 2), "USD": ("$", 2), "EUR": ("€", 2), "GBP": ("£", 2), "AED": ("AED ", 2),
    "AUD": ("A$", 2), "CAD": ("C$", 2), "SGD": ("S$", 2), "JPY": ("¥", 0),
}
EUROZONE = ["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"]
COUNTRY_CURRENCY = {"IN": "INR", "US": "USD", "GB": "GBP", "AE": "AED", "AU": "AUD", "CA": "CAD", "SG": "SGD", "JP": "JPY",
                    **{c: "EUR" for c in EUROZONE}}


def decimals(cur: str) -> int:
    return CURRENCIES.get(cur, ("", 2))[1]


def to_dt(v) -> datetime | None:
    if not v:
        return None
    if isinstance(v, str):
        v = datetime.fromisoformat(v.replace("Z", "+00:00"))
    return v if v.tzinfo else v.replace(tzinfo=timezone.utc)


def in_window(starts, ends, now: datetime) -> bool:
    s, e = to_dt(starts), to_dt(ends)
    return (s is None or s <= now) and (e is None or now < e)


def discount_active(d: dict | None, now: datetime) -> bool:
    return bool(d) and d.get("type", "none") != "none" and not d.get("paused") and in_window(d.get("starts_at"), d.get("ends_at"), now)


def discount_amount(base: int, kind: str, value: float) -> int:
    """Discount in minor units, clamped so the final price is never negative."""
    if base <= 0 or value is None or value <= 0:
        return 0
    if kind == "percentage":
        amt = round(base * min(float(value), 100) / 100)
    elif kind == "fixed":
        amt = int(value)
    elif kind == "sale_price":
        amt = base - int(value)
    else:
        return 0
    return max(0, min(base, amt))


def campaign_status(c: dict, now: datetime) -> str:
    if c.get("paused"):
        return "paused"
    s, e = to_dt(c.get("starts_at")), to_dt(c.get("ends_at"))
    if e and now >= e:
        return "ended"
    if s and now < s:
        return "scheduled"
    return "active"


def campaign_applies(c: dict, product: dict, now: datetime) -> bool:
    if campaign_status(c, now) != "active" or not product.get("campaign_eligible", True):
        return False
    if product.get("id") in (c.get("excluded_product_ids") or []):
        return False
    scope = c.get("scope", "all")
    if scope == "all":
        return True
    if scope == "products":
        return product.get("id") in (c.get("product_ids") or [])
    if scope == "categories":
        return product.get("category_id") in (c.get("category_ids") or [])
    return False


def best_discount(product: dict, variant_id: str | None, base: int, campaigns: list, now: datetime, allow_stacking=False):
    """Return (discount_minor, source, campaign|None) in the product's base currency."""
    cands = []
    d = product.get("discount") or {}
    if discount_active(d, now) and (not d.get("variant_ids") or variant_id in d["variant_ids"]):
        cands.append((discount_amount(base, d["type"], d.get("value", 0)), "product", None))
    for c in campaigns:
        if campaign_applies(c, product, now):
            cands.append((discount_amount(base, c.get("discount_type", "percentage"), c.get("discount_value", 0)), "campaign", c))
    cands = [x for x in cands if x[0] > 0]
    if not cands:
        return 0, None, None
    if allow_stacking:
        total = min(base, sum(x[0] for x in cands))
        camp = next((x[2] for x in cands if x[2]), None)
        return total, "stacked", camp
    return max(cands, key=lambda x: x[0])


def convert(amount_minor: int, from_cur: str, to_cur: str, rates: dict) -> int | None:
    """rates are relative to one common base (value of 1 base unit in each currency)."""
    if from_cur == to_cur:
        return int(amount_minor)
    rf, rt = rates.get(from_cur), rates.get(to_cur)
    if not rf or not rt or rf <= 0 or rt <= 0:
        return None
    major = amount_minor / (10 ** decimals(from_cur))
    out = major * (rt / rf)
    if not math.isfinite(out):
        return None
    return int(round(out * (10 ** decimals(to_cur))))


def apply_rounding(amount_minor: int, cur: str, rule: dict | None) -> int:
    mode = (rule or {}).get("mode", "none")
    unit = 10 ** decimals(cur)
    if mode == "whole":
        return max(unit if amount_minor > 0 else 0, int(round(amount_minor / unit)) * unit)
    if mode == "ninety_nine":
        if decimals(cur) == 0 or amount_minor < unit:
            return amount_minor
        return int(math.ceil(amount_minor / unit)) * unit - 1
    if mode == "custom":
        step = max(1, int(float((rule or {}).get("step", 1)) * unit))
        return max(step, int(round(amount_minor / step)) * step)
    return amount_minor


def fmt(amount_minor: int | None, cur: str, force_decimals: bool = False) -> str:
    if amount_minor is None:
        return ""
    sym, dec = CURRENCIES.get(cur, (cur + " ", 2))
    major = amount_minor / (10 ** dec)
    whole = dec == 0 or (amount_minor % (10 ** dec) == 0 and not force_decimals)
    body = f"{major:,.0f}" if whole else f"{major:,.{dec}f}"
    return f"{sym}{body}"


def price_product(product: dict, *, currency: str, rates: dict, campaigns: list, now: datetime,
                  rounding: dict | None = None, allow_stacking=False, variant: dict | None = None,
                  rates_at=None) -> dict:
    base_cur = product.get("base_currency", "INR")
    base = int((variant or {}).get("price_minor") or product.get("base_price_minor") or 0)
    vid = (variant or {}).get("id")
    disc, source, camp = best_discount(product, vid, base, campaigns, now, allow_stacking)
    compare = int(product.get("compare_at_minor") or 0)
    original_base = max(compare, base) if (disc > 0 or compare > base) else None
    final_base = base - disc

    regional = next((r for r in product.get("regional_prices") or [] if r.get("currency") == currency), None)
    kind, cur = "base", base_cur
    if regional and currency in CURRENCIES:
        kind, cur = "regional", currency
        rp = int(regional["price_minor"])
        if regional.get("sale_price_minor") and 0 < int(regional["sale_price_minor"]) < rp:
            final, source, camp = int(regional["sale_price_minor"]), "regional_sale", None
        else:
            final = rp - round(rp * disc / base) if base and disc else rp
        rc = int(regional.get("compare_at_minor") or 0)
        original = max(rc, rp) if (final < rp or rc > rp) else None
    elif currency != base_cur:
        f = convert(final_base, base_cur, currency, rates)
        o = convert(original_base, base_cur, currency, rates) if original_base else None
        if f is not None and (original_base is None or o is not None):
            kind, cur = "converted", currency
            final = apply_rounding(f, cur, rounding)
            original = apply_rounding(o, cur, rounding) if o else None
        else:
            final, original = final_base, original_base
    else:
        final, original = final_base, original_base
    if kind == "base" and (rounding or {}).get("mode", "none") != "none":
        final = apply_rounding(int(final), cur, rounding)
        original = apply_rounding(int(original), cur, rounding) if original else None

    final = max(0, int(final))
    if original is not None and original <= final:
        original = None
    savings = (original - final) if original else 0
    pct_off = int(round(savings / original * 100)) if original else 0
    unit = 10 ** decimals(cur)
    fd = any(v and v % unit for v in (final, original, savings))  # one consistent format across the three numbers
    return {
        "currency": cur, "symbol": CURRENCIES.get(cur, (cur, 2))[0], "decimals": decimals(cur),
        "amount_minor": final, "original_minor": original, "savings_minor": savings, "savings_percent": pct_off,
        "formatted": fmt(final, cur, fd), "original_formatted": fmt(original, cur, fd) if original else None,
        "savings_formatted": fmt(savings, cur, fd) if savings else None,
        "is_discounted": savings > 0, "discount_source": source if savings > 0 else None,
        "campaign": ({"id": camp["id"], "name": camp.get("name"), "ends_at": camp.get("ends_at")} if camp and savings > 0 else None),
        "pricing_kind": kind, "requested_currency": currency, "fallback": currency != cur,
        "base_currency": base_cur, "base_amount_minor": final if kind == "base" else max(0, final_base),
        "rates_at": rates_at if kind == "converted" else None,
    }
