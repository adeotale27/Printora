import re
from urllib.parse import quote


def normalise_number(number: str | None) -> str:
    return re.sub(r"\D", "", number or "")


def build_message(*, brand: str, product_name: str, sku: str, quantity: int, variant: str | None,
                  options: dict, price_text: str, coupon: str | None, message: str, reference: str) -> str:
    lines = [f"Hello {brand}, I'd like to enquire about:", "", f"Product: {product_name}", f"SKU: {sku}", f"Quantity: {quantity}"]
    if variant:
        lines.append(f"Variant: {variant}")
    for k, v in (options or {}).items():
        if v:
            lines.append(f"{k.capitalize()}: {v}")
    lines.append(f"Displayed price: {price_text} each")
    if coupon:
        lines.append(f"Coupon requested: {coupon} (subject to confirmation)")
    if message:
        lines += ["", f"Note: {message}"]
    lines += ["", f"Enquiry ref: {reference}"]
    return "\n".join(lines)


def build_url(number: str, text: str) -> str | None:
    digits = normalise_number(number)
    if len(digits) < 8:
        return None
    return f"https://wa.me/{digits}?text={quote(text, safe='')}"
