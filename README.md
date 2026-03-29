# GalaxyForge

Galaxy generation and management API. Generates procedural star maps using density-based distribution images, Delaunay triangulation for hyperlane networks, and physics-based stellar system generation.

## Architecture

```
galaxyforge/          # Core Python package
apps/api/             # FastAPI application
deploy/               # Docker Compose and environment config
```

## Setup

```bash
pip install -e .
```

Copy `deploy/.env.example` to `deploy/.env` and fill in your `MONGO_URI`.

## Running

```bash
uvicorn apps.api.app.main:app --reload
```

## API

- `GET /galaxy` — fetch stored galaxy
- `POST /galaxy/generate` — generate a new galaxy
- `POST /galaxy/generate-system` — generate a single star system
- `PATCH /galaxy/star/{idx}` — update a star
- `POST /galaxy/star` — add a star
- `DELETE /galaxy/star/{idx}` — delete a star
- `POST /galaxy/hyperlane` — add a hyperlane
- `DELETE /galaxy/hyperlane/{idx}` — delete a hyperlane
- `PUT /galaxy/countries` — update country definitions
