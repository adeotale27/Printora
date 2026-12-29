"""Rate limiting and client IP helpers."""
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[-1].strip()  # right-most hop is added by our trusted ingress; left values are client-controlled
    return request.client.host if request.client else "unknown"


class RateLimiter:
    """In-process sliding window. For multi-instance deployments move this to a shared store (see SECURITY.md)."""

    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str, limit: int, window_s: int):
        t = time.time()
        q = self.hits[key]
        while q and q[0] <= t - window_s:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, "Too many requests. Please wait and try again.")
        q.append(t)
        if len(self.hits) > 50000:
            self.hits.clear()


limiter = RateLimiter()


def rate_limit(bucket: str, limit: int, window_s: int):
    def dep(request: Request):
        limiter.check(f"{bucket}:{client_ip(request)}", limit, window_s)
    return dep
