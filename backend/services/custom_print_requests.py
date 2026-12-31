CUSTOM_PRINT_TRACKING_STATUSES = (
    "submitted",
    "reviewing",
    "quoted",
    "approved",
    "printing",
    "shipped",
    "closed",
)


def normalize_custom_print_status(status: str) -> str:
    if status == "accepted":
        return "approved"
    return status


def customer_custom_print_status(status: str) -> str:
    normalized = normalize_custom_print_status(status)
    if normalized == "new":
        return "submitted"
    return normalized


def custom_print_tracking_payload(request_doc: dict) -> dict:
    current_status = customer_custom_print_status(request_doc.get("status", ""))
    if current_status not in CUSTOM_PRINT_TRACKING_STATUSES:
        raise ValueError("Stored custom print request status is invalid")

    history = request_doc.get("status_history") or [
        {"status": "new", "at": request_doc.get("created_at")}
    ]
    if normalize_custom_print_status(request_doc.get("status", "")) != "new" and not request_doc.get("status_history"):
        history.append({"status": request_doc["status"], "at": None})

    timeline = []
    for event in history:
        status = customer_custom_print_status(event.get("status", ""))
        if status not in CUSTOM_PRINT_TRACKING_STATUSES:
            raise ValueError("Stored custom print request history is invalid")
        timeline.append({"status": status, "at": event.get("at")})

    return {
        "reference": request_doc["reference"],
        "object_name": request_doc["object_name"],
        "quantity": request_doc["quantity"],
        "status": current_status,
        "timeline": timeline,
    }
