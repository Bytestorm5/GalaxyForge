from __future__ import annotations

from datetime import datetime
from math import log1p
from typing import Any, Dict, List, Optional, Sequence, Tuple

from bson import ObjectId
from pydantic import BaseModel, Field, validator

from .types import PlanetType, StarType


Coordinate = Tuple[int, int]


# ── Galaxy models ────────────────────────────────────────────────────────────

class CelestialBody(BaseModel):
    name: str = ""
    type: PlanetType | StarType
    distance_au: float  # distance from star in AU
    angle_deg: float  # angle in degrees
    radius_km: float
    color: Tuple[int, int, int] | None = None
    lore: str = ""  # free-form worldbuilding notes for this body


class TimelineEvent(BaseModel):
    year: int
    type: str
    data: Dict[str, Any] = Field(default_factory=dict)


class Timeline(BaseModel):
    events: List[TimelineEvent] = Field(default_factory=list)


def default_system_timeline() -> Timeline:
    return Timeline(
        events=[
            TimelineEvent(
                year=0,
                type="admin_divisions",
                data={"admin_levels": [None, None, None, None]},
            )
        ]
    )


class Star(BaseModel):
    x: int
    y: int
    name: str = ""
    description: str = ""  # short tagline (e.g. "A G type star")
    lore: str = ""  # long-form worldbuilding notes for this system
    star_type: StarType = StarType.G
    admin_levels: List[Optional[int]] = Field(default_factory=lambda: [None, None, None, None])
    bodies: List[CelestialBody] = Field(default_factory=list)
    timeline: Timeline = Field(default_factory=default_system_timeline)

    def as_tuple(self) -> Coordinate:
        return (self.x, self.y)


class Hyperlane(BaseModel):
    a: int
    b: int

    @validator("b")
    def prevent_self_link(cls, v, values):
        if "a" in values and values["a"] == v:
            raise ValueError("hyperlane endpoints must be different")
        return v

    def as_pair(self) -> List[int]:
        return [self.a, self.b]


class ResourceDefinition(BaseModel):
    name: str
    color: Tuple[int, int, int]
    rarity: float = Field(0.5, ge=0.0, le=1.0)
    centricity: float = Field(0.0, ge=-1.0, le=1.0)


class ResourceRegion(BaseModel):
    id: int
    systems: List[int]


class ClusterDefinition(BaseModel):
    name: str
    color: Tuple[int, int, int] = Field(default_factory=lambda: (255, 255, 255))
    lore: str = ""


class ProvinceDefinition(BaseModel):
    name: str
    color: Tuple[int, int, int] = Field(default_factory=lambda: (255, 255, 255))
    lore: str = ""
    clusters: List[ClusterDefinition] = Field(default_factory=list)


class SectorDefinition(BaseModel):
    name: str
    color: Tuple[int, int, int] = Field(default_factory=lambda: (255, 255, 255))
    lore: str = ""
    provinces: List[ProvinceDefinition] = Field(default_factory=list)


class CountryDefinition(BaseModel):
    name: str
    color: Tuple[int, int, int]
    lore: str = ""
    sectors: List[SectorDefinition] = Field(default_factory=list)
    timeline: Timeline = Field(default_factory=Timeline)


class Galaxy(BaseModel):
    width: int
    height: int
    overview: str = ""  # galaxy-wide codex / story overview
    stars: List[Star]
    hyperlanes: List[Hyperlane]
    resources: List[ResourceRegion] = Field(default_factory=list)
    countries: List[CountryDefinition] = Field(default_factory=list)

    class Config:
        validate_assignment = True

    @classmethod
    def from_legacy(cls, data: dict) -> "Galaxy":
        stars = []
        for star_data in data.get("stars", []):
            if isinstance(star_data, list) and len(star_data) == 2:
                stars.append(Star(x=int(star_data[0]), y=int(star_data[1])))
            else:
                stars.append(Star(**star_data))
        hyperlanes = [Hyperlane(a=int(pair[0]), b=int(pair[1])) for pair in data.get("hyperlanes", [])]
        resources = [
            ResourceRegion(id=int(entry["id"]), systems=[int(s) for s in entry.get("systems", [])])
            for entry in data.get("resources", [])
        ]
        countries = [
            CountryDefinition(**entry)
            for entry in data.get("countries", [])
        ]
        return cls(
            width=int(data.get("width", 0)),
            height=int(data.get("height", 0)),
            stars=stars,
            hyperlanes=hyperlanes,
            resources=resources,
            countries=countries,
        )

    def to_legacy(self) -> dict:
        return {
            "width": self.width,
            "height": self.height,
            "stars": [s.model_dump() for s in self.stars],
            "hyperlanes": [h.as_pair() for h in self.hyperlanes],
            "resources": [r.model_dump() for r in self.resources],
            "countries": [c.model_dump() for c in self.countries],
        }

    def remove_star(self, idx: int) -> None:
        if idx < 0 or idx >= len(self.stars):
            return
        self.stars[idx] = Star(x=-1, y=-1)
        self.hyperlanes = [lane for lane in self.hyperlanes if idx not in (lane.a, lane.b)]
        for region in self.resources:
            region.systems = [s for s in region.systems if s != idx]


def infrastructure_speed_multiplier(level: int) -> float:
    level = max(1, level)
    return 1.0 + 0.25 * log1p(level - 1)


# ── Multi-user models ─────────────────────────────────────────────────────────

class User(BaseModel):
    id: str = Field(default_factory=lambda: str(ObjectId()))
    username: str
    email: str
    hashed_password: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        populate_by_name = True


class Project(BaseModel):
    id: str = Field(default_factory=lambda: str(ObjectId()))
    name: str
    owner_id: str
    public_view: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Config:
        populate_by_name = True


class ProjectMember(BaseModel):
    project_id: str
    user_id: str
    role: str  # 'owner' | 'write' | 'view'
