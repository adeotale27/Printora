import sys
from pathlib import Path

ROOT_DIR = Path(__file__).parent
sys.path.insert(0, str(ROOT_DIR))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT_DIR / ".env")

import asyncio  # noqa: E402
import logging  # noqa: E402
import os  # noqa: E402
from contextlib import asynccontextmanager, suppress  # noqa: E402

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402

from clerk_auth import clerk_router  # noqa: E402
from core.db import client, db, ensure_indexes  # noqa: E402
from core.observability import ObservabilityMiddleware, request_id_var, setup_logging  # noqa: E402
from routers import admin_catalog, admin_ops, auth, catalog, public  # noqa: E402

setup_logging()
log = logging.getLogger("printora")

if os.environ.get("APP_ENV") == "production" and os.environ.get("CUSTOMER_TEST_TOKEN"):
    raise RuntimeError("CUSTOMER_TEST_TOKEN must not be set in production")


async def _seed_all(*fns):
    for fn in fns:
        try:
            await fn()
        except Exception:
            log.exception("seed step failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    import jobs
    from seed import seed, seed_demo
    from services.admin_auth import bootstrap_admin
    await ensure_indexes()
    await bootstrap_admin()
    stop = asyncio.Event()
    seed_task = asyncio.create_task(_seed_all(seed, seed_demo))
    job_task = None
    if os.environ.get("VERCEL") == "1":
        log.info("background scheduler disabled in Vercel Functions")
    else:
        job_task = asyncio.create_task(jobs.run_forever(stop))
    yield
    stop.set()
    for t in (seed_task, job_task):
        if t is None:
            continue
        t.cancel()
        with suppress(asyncio.CancelledError, Exception):
            await t
    from storage import close_storage_client
    close_storage_client()
    client.close()
    log.info("shutdown complete")


app = FastAPI(title="Printora API", lifespan=lifespan,
              docs_url=None if os.environ.get("APP_ENV") == "production" else "/api/docs", redoc_url=None,
              openapi_url=None if os.environ.get("APP_ENV") == "production" else "/api/openapi.json")


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errors = [{"field": ".".join(str(x) for x in e["loc"][1:]), "message": e["msg"].removeprefix("Value error, ")} for e in exc.errors()]
    return JSONResponse({"detail": errors[0]["message"] if errors else "Invalid input", "errors": errors,
                         "request_id": request_id_var.get()}, status_code=422)


@app.exception_handler(HTTPException)
async def http_handler(request: Request, exc: HTTPException):
    return JSONResponse({"detail": exc.detail, "request_id": request_id_var.get()}, status_code=exc.status_code, headers=exc.headers)


for r in (auth.router, public.router, catalog.router, admin_catalog.router, admin_ops.router, clerk_router):
    app.include_router(r)

app.add_middleware(ObservabilityMiddleware, db=db)
origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_credentials=origins != ["*"], allow_origins=origins or [],
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "Idempotency-Key", "X-Request-ID"])
