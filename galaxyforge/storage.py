from __future__ import annotations

from typing import Iterable, List, Optional

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from .db import get_database
from .models import (
    CelestialBody,
    CountryDefinition,
    Galaxy,
    Hyperlane,
    Project,
    ProjectMember,
    ResourceDefinition,
    ResourceRegion,
    Star,
    User,
)


# ─────────────────────────────────────────────────────────────────────────────
# Internal helpers
# ─────────────────────────────────────────────────────────────────────────────

def _strip_doc(doc: dict, *, remove_idx: bool = True) -> dict:
    data = dict(doc)
    data.pop("_id", None)
    data.pop("project_id", None)
    if remove_idx:
        data.pop("idx", None)
    return data


def _ensure_meta(db, project_id: str) -> dict:
    meta = db["galaxy_meta"].find_one({"project_id": project_id})
    if not meta:
        meta = {
            "project_id": project_id,
            "width": 0,
            "height": 0,
            "star_count": 0,
            "hyperlane_count": 0,
            "resource_count": 0,
            "country_count": 0,
        }
        db["galaxy_meta"].insert_one(meta)
    return meta


# ─────────────────────────────────────────────────────────────────────────────
# Galaxy CRUD (all scoped to project_id)
# ─────────────────────────────────────────────────────────────────────────────

def get_galaxy_meta(project_id: str) -> dict:
    db = get_database()
    return _ensure_meta(db, project_id)


def load_galaxy(project_id: str) -> Galaxy:
    db = get_database()
    meta = _ensure_meta(db, project_id)

    stars = [
        Star(**_strip_doc(doc))
        for doc in db["stars"].find({"project_id": project_id}).sort("idx", 1)
    ]
    hyperlanes = [
        Hyperlane(**_strip_doc(doc))
        for doc in db["hyperlanes"].find({"project_id": project_id}).sort("idx", 1)
    ]
    resources = [
        ResourceRegion(**_strip_doc(doc))
        for doc in db["resources"].find({"project_id": project_id}).sort("id", 1)
    ]
    countries = [
        CountryDefinition(**_strip_doc(doc))
        for doc in db["countries"].find({"project_id": project_id}).sort("idx", 1)
    ]

    return Galaxy(
        width=int(meta.get("width", 0)),
        height=int(meta.get("height", 0)),
        overview=str(meta.get("overview", "")),
        stars=stars,
        hyperlanes=hyperlanes,
        resources=resources,
        countries=countries,
    )


def save_galaxy(project_id: str, galaxy: Galaxy) -> None:
    db = get_database()
    db["galaxy_meta"].update_one(
        {"project_id": project_id},
        {
            "$set": {
                "width": int(galaxy.width),
                "height": int(galaxy.height),
                "overview": galaxy.overview,
                "star_count": len(galaxy.stars),
                "hyperlane_count": len(galaxy.hyperlanes),
                "resource_count": len(galaxy.resources),
            }
        },
        upsert=True,
    )

    db["stars"].delete_many({"project_id": project_id})
    if galaxy.stars:
        db["stars"].insert_many(
            [
                {"project_id": project_id, **star.model_dump(), "idx": idx}
                for idx, star in enumerate(galaxy.stars)
            ]
        )

    db["hyperlanes"].delete_many({"project_id": project_id})
    if galaxy.hyperlanes:
        db["hyperlanes"].insert_many(
            [
                {"project_id": project_id, "idx": idx, **lane.model_dump()}
                for idx, lane in enumerate(galaxy.hyperlanes)
            ]
        )

    db["resources"].delete_many({"project_id": project_id})
    if galaxy.resources:
        db["resources"].insert_many(
            [{"project_id": project_id, **res.model_dump()} for res in galaxy.resources]
        )

    if galaxy.countries:
        save_country_definitions(project_id, galaxy.countries)


def load_resource_definitions(project_id: str) -> List[ResourceDefinition]:
    db = get_database()
    return [
        ResourceDefinition(**_strip_doc(doc))
        for doc in db["resource_definitions"].find({"project_id": project_id}).sort("idx", 1)
    ]


def save_resource_definitions(project_id: str, resources: Iterable[ResourceDefinition]) -> None:
    db = get_database()
    db["resource_definitions"].delete_many({"project_id": project_id})
    resource_list = list(resources)
    if resource_list:
        db["resource_definitions"].insert_many(
            [
                {"project_id": project_id, **resource.model_dump(), "idx": idx}
                for idx, resource in enumerate(resource_list)
            ]
        )


def load_country_definitions(project_id: str) -> List[CountryDefinition]:
    db = get_database()
    return [
        CountryDefinition(**_strip_doc(doc))
        for doc in db["countries"].find({"project_id": project_id}).sort("idx", 1)
    ]


def save_country_definitions(project_id: str, countries: Iterable[CountryDefinition]) -> None:
    db = get_database()
    country_list = list(countries)
    for idx, country in enumerate(country_list):
        db["countries"].replace_one(
            {"project_id": project_id, "idx": idx},
            {"project_id": project_id, **country.model_dump(), "idx": idx},
            upsert=True,
        )
    db["countries"].delete_many(
        {"project_id": project_id, "idx": {"$gte": len(country_list)}}
    )
    db["galaxy_meta"].update_one(
        {"project_id": project_id},
        {"$set": {"country_count": len(country_list)}},
        upsert=True,
    )


def set_galaxy_overview(project_id: str, overview: str) -> None:
    db = get_database()
    db["galaxy_meta"].update_one(
        {"project_id": project_id},
        {"$set": {"overview": overview}},
        upsert=True,
    )


def get_star_count(project_id: str) -> int:
    db = get_database()
    meta = _ensure_meta(db, project_id)
    return int(meta.get("star_count", 0))


def update_star(project_id: str, idx: int, star: Star) -> bool:
    db = get_database()
    result = db["stars"].update_one(
        {"project_id": project_id, "idx": idx},
        {"$set": {"project_id": project_id, **star.model_dump(), "idx": idx}},
    )
    return result.matched_count > 0


def update_star_fields(project_id: str, idx: int, fields: dict) -> bool:
    if not fields:
        return False
    db = get_database()
    result = db["stars"].update_one(
        {"project_id": project_id, "idx": idx}, {"$set": fields}
    )
    return result.matched_count > 0


def get_star(project_id: str, idx: int) -> Star | None:
    db = get_database()
    doc = db["stars"].find_one({"project_id": project_id, "idx": idx})
    if not doc:
        return None
    return Star(**_strip_doc(doc))


def add_body(project_id: str, star_idx: int, body: CelestialBody) -> int | None:
    star = get_star(project_id, star_idx)
    if not star:
        return None
    star.bodies.append(body)
    update_star(project_id, star_idx, star)
    return len(star.bodies) - 1


def update_body(project_id: str, star_idx: int, body_idx: int, body: CelestialBody) -> bool:
    star = get_star(project_id, star_idx)
    if not star or body_idx < 0 or body_idx >= len(star.bodies):
        return False
    star.bodies[body_idx] = body
    return update_star(project_id, star_idx, star)


def delete_body(project_id: str, star_idx: int, body_idx: int) -> bool:
    star = get_star(project_id, star_idx)
    if not star or body_idx < 0 or body_idx >= len(star.bodies):
        return False
    star.bodies = [b for i, b in enumerate(star.bodies) if i != body_idx]
    return update_star(project_id, star_idx, star)


def add_star(project_id: str, star: Star, width: int, height: int) -> int:
    db = get_database()
    meta = db["galaxy_meta"].find_one_and_update(
        {"project_id": project_id},
        {
            "$setOnInsert": {
                "hyperlane_count": 0,
                "resource_count": 0,
                "country_count": 0,
            },
            "$inc": {"star_count": 1},
            "$max": {"width": int(width), "height": int(height)},
        },
        upsert=True,
        return_document=ReturnDocument.BEFORE,
    )
    idx = int(meta.get("star_count", 0)) if meta else 0
    db["stars"].insert_one({"project_id": project_id, **star.model_dump(), "idx": idx})
    return idx


def delete_star(project_id: str, idx: int) -> bool:
    db = get_database()
    deleted = db["stars"].delete_one({"project_id": project_id, "idx": idx})
    if deleted.deleted_count == 0:
        return False

    stars_to_shift = list(
        db["stars"].find({"project_id": project_id, "idx": {"$gt": idx}}).sort("idx", 1)
    )
    for star in stars_to_shift:
        db["stars"].update_one(
            {"_id": star["_id"]}, {"$set": {"idx": star["idx"] - 1}}
        )

    lanes = list(db["hyperlanes"].find({"project_id": project_id}).sort("idx", 1))
    updated_lanes = []
    for lane in lanes:
        a = int(lane["a"])
        b = int(lane["b"])
        if a == idx or b == idx:
            continue
        if a > idx:
            a -= 1
        if b > idx:
            b -= 1
        if a == b:
            continue
        updated_lanes.append({"project_id": project_id, "idx": len(updated_lanes), "a": a, "b": b})

    db["hyperlanes"].delete_many({"project_id": project_id})
    if updated_lanes:
        db["hyperlanes"].insert_many(updated_lanes)

    resources = list(db["resources"].find({"project_id": project_id}).sort("id", 1))
    updated_resources = []
    for region in resources:
        systems = [
            (system - 1 if system > idx else system)
            for system in region.get("systems", [])
            if system != idx
        ]
        updated_resources.append(
            {"project_id": project_id, "id": int(region["id"]), "systems": systems}
        )

    db["resources"].delete_many({"project_id": project_id})
    if updated_resources:
        db["resources"].insert_many(updated_resources)

    db["galaxy_meta"].update_one(
        {"project_id": project_id},
        {
            "$inc": {"star_count": -1},
            "$set": {
                "hyperlane_count": len(updated_lanes),
                "resource_count": len(updated_resources),
            },
        },
    )
    return True


def add_hyperlane(project_id: str, a: int, b: int) -> int:
    db = get_database()
    existing = db["hyperlanes"].find_one(
        {
            "project_id": project_id,
            "$or": [{"a": a, "b": b}, {"a": b, "b": a}],
        }
    )
    if existing:
        return int(existing["idx"])

    meta = db["galaxy_meta"].find_one_and_update(
        {"project_id": project_id},
        {
            "$setOnInsert": {
                "width": 0,
                "height": 0,
                "star_count": 0,
                "resource_count": 0,
                "country_count": 0,
            },
            "$inc": {"hyperlane_count": 1},
        },
        upsert=True,
        return_document=ReturnDocument.BEFORE,
    )
    idx = int(meta.get("hyperlane_count", 0)) if meta else 0
    db["hyperlanes"].insert_one({"project_id": project_id, "idx": idx, "a": a, "b": b})
    return idx


def delete_hyperlane(project_id: str, idx: int) -> bool:
    db = get_database()
    deleted = db["hyperlanes"].delete_one({"project_id": project_id, "idx": idx})
    if deleted.deleted_count == 0:
        return False

    lanes_to_shift = list(
        db["hyperlanes"].find({"project_id": project_id, "idx": {"$gt": idx}}).sort("idx", 1)
    )
    for lane in lanes_to_shift:
        db["hyperlanes"].update_one(
            {"_id": lane["_id"]}, {"$set": {"idx": lane["idx"] - 1}}
        )

    db["galaxy_meta"].update_one(
        {"project_id": project_id},
        {"$inc": {"hyperlane_count": -1}},
    )
    return True


# ─────────────────────────────────────────────────────────────────────────────
# User CRUD
# ─────────────────────────────────────────────────────────────────────────────

def _user_from_doc(doc: dict) -> User:
    data = dict(doc)
    data.pop("_id", None)
    return User(**data)


def create_user(username: str, email: str, hashed_password: str) -> User:
    db = get_database()
    user = User(username=username, email=email, hashed_password=hashed_password)
    db["users"].insert_one({"_id": user.id, **user.model_dump()})
    return user


def get_user_by_username(username: str) -> User | None:
    db = get_database()
    doc = db["users"].find_one({"username": username})
    return _user_from_doc(doc) if doc else None


def get_user_by_id(user_id: str) -> User | None:
    db = get_database()
    doc = db["users"].find_one({"id": user_id})
    return _user_from_doc(doc) if doc else None


# ─────────────────────────────────────────────────────────────────────────────
# Project CRUD
# ─────────────────────────────────────────────────────────────────────────────

def _project_from_doc(doc: dict) -> Project:
    data = dict(doc)
    data.pop("_id", None)
    return Project(**data)


def create_project(owner_id: str, name: str, public_view: bool = False) -> Project:
    db = get_database()
    project = Project(name=name, owner_id=owner_id, public_view=public_view)
    db["projects"].insert_one({"_id": project.id, **project.model_dump()})
    # Owner is automatically a member with role 'owner'
    db["project_members"].insert_one(
        {"project_id": project.id, "user_id": owner_id, "role": "owner"}
    )
    return project


def get_project(project_id: str) -> Project | None:
    db = get_database()
    doc = db["projects"].find_one({"id": project_id})
    return _project_from_doc(doc) if doc else None


def update_project(project_id: str, name: str | None = None, public_view: bool | None = None) -> bool:
    db = get_database()
    fields: dict = {}
    if name is not None:
        fields["name"] = name
    if public_view is not None:
        fields["public_view"] = public_view
    if not fields:
        return False
    result = db["projects"].update_one({"id": project_id}, {"$set": fields})
    return result.matched_count > 0


def delete_project(project_id: str) -> bool:
    db = get_database()
    result = db["projects"].delete_one({"id": project_id})
    if result.deleted_count == 0:
        return False
    # Cascade delete all project data
    for col in ["stars", "hyperlanes", "resources", "countries", "resource_definitions", "galaxy_meta"]:
        db[col].delete_many({"project_id": project_id})
    db["project_members"].delete_many({"project_id": project_id})
    return True


def list_projects_for_user(user_id: str) -> List[Project]:
    db = get_database()
    member_docs = list(db["project_members"].find({"user_id": user_id}))
    project_ids = [m["project_id"] for m in member_docs]
    projects = []
    for pid in project_ids:
        doc = db["projects"].find_one({"id": pid})
        if doc:
            projects.append(_project_from_doc(doc))
    return projects


def get_user_role(user_id: str, project_id: str) -> str | None:
    db = get_database()
    doc = db["project_members"].find_one(
        {"project_id": project_id, "user_id": user_id}
    )
    return doc["role"] if doc else None


def add_project_member(project_id: str, user_id: str, role: str) -> None:
    db = get_database()
    db["project_members"].replace_one(
        {"project_id": project_id, "user_id": user_id},
        {"project_id": project_id, "user_id": user_id, "role": role},
        upsert=True,
    )


def remove_project_member(project_id: str, user_id: str) -> bool:
    db = get_database()
    result = db["project_members"].delete_one(
        {"project_id": project_id, "user_id": user_id}
    )
    return result.deleted_count > 0


def list_project_members(project_id: str) -> List[dict]:
    db = get_database()
    members = list(db["project_members"].find({"project_id": project_id}))
    result = []
    for m in members:
        user_doc = db["users"].find_one({"id": m["user_id"]})
        if user_doc:
            result.append({
                "user_id": m["user_id"],
                "username": user_doc.get("username", ""),
                "email": user_doc.get("email", ""),
                "role": m["role"],
            })
    return result
