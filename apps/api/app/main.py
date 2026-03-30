from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import logging
import os
import time
import uuid

from .dependencies import get_settings
from .routes import auth, galaxy, projects

# ── Logging setup ─────────────────────────────────────────────────────────────
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=LOG_LEVEL,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("galaxyforge")

settings = get_settings()

app = FastAPI(title="GalaxyForge API", version="0.2.0")

raw_origins = os.getenv("ASARTO_CORS_ORIGINS", "*")
cors_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
allow_credentials = os.getenv("ASARTO_CORS_ALLOW_CREDENTIALS", "false").lower() in (
    "1",
    "true",
    "yes",
)
if allow_credentials and "*" in cors_origins:
    allow_credentials = False

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(galaxy.router)


# ── Request logging middleware ─────────────────────────────────────────────────
@app.middleware("http")
async def log_requests(request: Request, call_next):
    request_id = str(uuid.uuid4())[:8]
    start = time.perf_counter()
    logger.info(f"[{request_id}] → {request.method} {request.url.path}")
    try:
        response = await call_next(request)
    except Exception as exc:
        elapsed = (time.perf_counter() - start) * 1000
        logger.error(f"[{request_id}] ✗ {request.method} {request.url.path} — unhandled exception after {elapsed:.1f}ms", exc_info=exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})
    elapsed = (time.perf_counter() - start) * 1000
    level = logging.WARNING if response.status_code >= 400 else logging.INFO
    logger.log(level, f"[{request_id}] ← {response.status_code} {request.method} {request.url.path} ({elapsed:.1f}ms)")
    return response


@app.get("/api/health")
@app.get("/health")  # keep for internal docker healthchecks
def health():
    return {"status": "ok", "database": settings.mongo_db}
