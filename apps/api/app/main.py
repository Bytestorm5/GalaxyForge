from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os

from .dependencies import get_settings
from .routes import auth, galaxy, projects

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


@app.get("/health")
def health():
    return {"status": "ok", "database": settings.mongo_db}
