from __future__ import annotations

import os

from pymongo import MongoClient
from pymongo.database import Database

_DEFAULT_DB_NAME = "galaxyforge"

_client: MongoClient | None = None
_database: Database | None = None
_indexes_ready = False


def _resolve_db_name() -> str:
    return (
        os.getenv("MONGO_DB_NAME")
        or os.getenv("MONGO_DB")
        or _DEFAULT_DB_NAME
    )


def _ensure_indexes(db: Database) -> None:
    # Drop legacy single-field unique indexes on galaxy collections (replaced by
    # compound project_id + idx indexes below).
    for col, old_name in [
        ("stars", "idx_1"),
        ("hyperlanes", "idx_1"),
        ("resource_definitions", "idx_1"),
        ("countries", "idx_1"),
        ("resources", "id_1"),
    ]:
        try:
            db[col].drop_index(old_name)
        except Exception:
            pass

    # Galaxy collections – scoped to project_id
    db["stars"].create_index([("project_id", 1), ("idx", 1)], unique=True)
    db["hyperlanes"].create_index([("project_id", 1), ("idx", 1)], unique=True)
    db["resource_definitions"].create_index([("project_id", 1), ("idx", 1)], unique=True)
    db["countries"].create_index([("project_id", 1), ("idx", 1)], unique=True)
    db["resources"].create_index([("project_id", 1), ("id", 1)], unique=True)
    db["galaxy_meta"].create_index("project_id", unique=True)

    # User / project collections
    db["users"].create_index("username", unique=True)
    db["users"].create_index("email", unique=True)
    db["projects"].create_index("owner_id")
    db["project_members"].create_index(
        [("project_id", 1), ("user_id", 1)], unique=True
    )


def get_database() -> Database:
    global _client, _database, _indexes_ready
    if _database is None:
        uri = os.getenv("MONGO_URI")
        if not uri:
            raise RuntimeError("MONGO_URI is required to use MongoDB storage")
        _client = MongoClient(uri)
        _database = _client[_resolve_db_name()]
    if not _indexes_ready:
        _ensure_indexes(_database)
        _indexes_ready = True
    return _database
