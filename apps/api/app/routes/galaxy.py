from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from galaxyforge.generation import generate_galaxy
from galaxyforge.random_names import generate_random_word
from galaxyforge.rendering import render_galaxy
from galaxyforge.storage import (
    add_body as add_body_to_store,
    add_hyperlane as add_hyperlane_to_store,
    add_star as add_star_to_store,
    delete_body as delete_body_from_store,
    delete_hyperlane as delete_hyperlane_from_store,
    delete_star as delete_star_from_store,
    get_star_count,
    load_country_definitions,
    load_galaxy,
    load_resource_definitions,
    save_country_definitions,
    save_galaxy,
    set_galaxy_overview,
    update_body as update_body_in_store,
    update_star as update_star_in_store,
    update_star_fields as update_star_fields_in_store,
)
from galaxyforge.system_generation import generate_system_profile

from ..dependencies import get_settings, require_project_access
from ..schemas.galaxy import (
    AddStarRequest,
    GalaxyResponse,
    GenerateRequest,
    GenerateSystemRequest,
    HyperlaneRequest,
    RenderRequest,
    SaveGalaxyRequest,
    UpdateBodyRequest,
    UpdateCountriesRequest,
    UpdateOverviewRequest,
    UpdateStarMetaRequest,
    UpdateStarRequest,
)

router = APIRouter(prefix="/api/projects/{project_id}/galaxy", tags=["galaxy"])

_view_access = require_project_access("view")
_write_access = require_project_access("write")


@router.get("", response_model=GalaxyResponse)
def fetch_galaxy(project_id: str, _project=Depends(_view_access), settings=Depends(get_settings)):
    galaxy = load_galaxy(project_id)
    resource_defs = load_resource_definitions(project_id)
    country_defs = load_country_definitions(project_id)
    return {"galaxy": galaxy, "resources": resource_defs, "countries": country_defs}


@router.post("", response_model=GalaxyResponse)
def persist_galaxy(
    project_id: str,
    payload: SaveGalaxyRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    save_galaxy(project_id, payload.galaxy)
    if payload.countries is not None:
        save_country_definitions(project_id, payload.countries)
    return {"galaxy": payload.galaxy, "countries": payload.countries}


@router.post("/generate", response_model=GalaxyResponse)
def generate(
    project_id: str,
    payload: GenerateRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    distribution = payload.distribution_path or settings.distribution_map
    if not distribution.exists():
        raise HTTPException(status_code=400, detail=f"Distribution map not found: {distribution}")

    resources = load_resource_definitions(project_id) if payload.use_resources else []
    countries = load_country_definitions(project_id)
    galaxy = generate_galaxy(distribution, payload.system_count, resources, payload.seed, countries)
    save_galaxy(project_id, galaxy)
    return {"galaxy": galaxy, "resources": resources, "countries": countries}


@router.post("/generate-system")
def generate_system(
    project_id: str,
    payload: GenerateSystemRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    profile = generate_system_profile(payload.galaxy, payload.star_index, payload.seed or 0)
    if profile is None:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid star index {payload.star_index} or coordinates",
        )
    profile["name"] = generate_random_word()
    return profile


@router.post("/render")
def render(
    project_id: str,
    payload: RenderRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    output_dir = payload.output_dir or settings.render_output
    galaxy = load_galaxy(project_id)
    resource_defs = load_resource_definitions(project_id)
    country_defs = load_country_definitions(project_id)
    outputs = render_galaxy(galaxy, resource_defs, country_defs, output_dir, settings.distribution_map)
    return {"outputs": {key: str(val) if val else None for key, val in outputs.items()}}


@router.patch("/star/{star_idx}")
def update_star(
    project_id: str,
    star_idx: int,
    payload: UpdateStarRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    if star_idx < 0 or not update_star_in_store(project_id, star_idx, payload.star):
        raise HTTPException(status_code=404, detail=f"Star {star_idx} not found")
    return {"star": payload.star}


@router.patch("/star/{star_idx}/meta")
def update_star_meta(
    project_id: str,
    star_idx: int,
    payload: UpdateStarMetaRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    fields = {k: v for k, v in payload.model_dump().items() if v is not None}
    if star_idx < 0 or not update_star_fields_in_store(project_id, star_idx, fields):
        raise HTTPException(status_code=404, detail=f"Star {star_idx} not found")
    return {"ok": True}


@router.post("/star/{star_idx}/body")
def add_body(
    project_id: str,
    star_idx: int,
    payload: UpdateBodyRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    idx = add_body_to_store(project_id, star_idx, payload.body)
    if idx is None:
        raise HTTPException(status_code=404, detail=f"Star {star_idx} not found")
    return {"index": idx}


@router.patch("/star/{star_idx}/body/{body_idx}")
def update_body(
    project_id: str,
    star_idx: int,
    body_idx: int,
    payload: UpdateBodyRequest,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    if not update_body_in_store(project_id, star_idx, body_idx, payload.body):
        raise HTTPException(
            status_code=404, detail=f"Body {body_idx} on star {star_idx} not found"
        )
    return {"ok": True}


@router.delete("/star/{star_idx}/body/{body_idx}")
def delete_body(
    project_id: str,
    star_idx: int,
    body_idx: int,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    if not delete_body_from_store(project_id, star_idx, body_idx):
        raise HTTPException(
            status_code=404, detail=f"Body {body_idx} on star {star_idx} not found"
        )
    return {"ok": True}


@router.post("/star")
def add_star(
    project_id: str,
    payload: AddStarRequest,
    _project=Depends(_write_access),
):
    index = add_star_to_store(project_id, payload.star, payload.width, payload.height)
    return {"index": index}


@router.delete("/star/{star_idx}")
def delete_star(
    project_id: str,
    star_idx: int,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    if star_idx < 0 or not delete_star_from_store(project_id, star_idx):
        raise HTTPException(status_code=404, detail=f"Star {star_idx} not found")
    return {"ok": True}


@router.post("/hyperlane")
def add_hyperlane(
    project_id: str,
    payload: HyperlaneRequest,
    _project=Depends(_write_access),
):
    if payload.a == payload.b:
        raise HTTPException(status_code=400, detail="Hyperlane endpoints must be different")
    star_count = get_star_count(project_id)
    if payload.a >= star_count or payload.b >= star_count:
        raise HTTPException(status_code=404, detail="Star index out of range")

    index = add_hyperlane_to_store(project_id, payload.a, payload.b)
    return {"index": index}


@router.delete("/hyperlane/{lane_idx}")
def delete_hyperlane(
    project_id: str,
    lane_idx: int,
    _project=Depends(_write_access),
    settings=Depends(get_settings),
):
    if lane_idx < 0 or not delete_hyperlane_from_store(project_id, lane_idx):
        raise HTTPException(status_code=404, detail=f"Hyperlane {lane_idx} not found")
    return {"ok": True}


@router.put("/countries")
def update_countries(
    project_id: str,
    payload: UpdateCountriesRequest,
    _project=Depends(_write_access),
):
    save_country_definitions(project_id, payload.countries)
    return {"countries": payload.countries}


@router.put("/overview")
def update_overview(
    project_id: str,
    payload: UpdateOverviewRequest,
    _project=Depends(_write_access),
):
    set_galaxy_overview(project_id, payload.overview)
    return {"overview": payload.overview}
