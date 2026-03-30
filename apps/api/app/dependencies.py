from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer

from .config import Settings

_ENV_PATH = Path(__file__).resolve().parents[3] / "deploy" / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


# ── Auth dependencies ─────────────────────────────────────────────────────────

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def get_current_user(token: Optional[str] = Depends(oauth2_scheme)):
    """Return the authenticated User or None if no/invalid token."""
    if not token:
        return None
    from galaxyforge.auth import decode_token
    from galaxyforge.storage import get_user_by_id

    user_id = decode_token(token)
    if not user_id:
        return None
    return get_user_by_id(user_id)


async def require_auth(user=Depends(get_current_user)):
    """Raise 401 if the request is not authenticated."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_project_access(min_role: str = "view"):
    """
    FastAPI dependency factory.

    Checks that the current user has at least *min_role* on the project.
    For ``min_role='view'``, projects with ``public_view=True`` are readable
    without authentication.
    """
    ROLES_ORDER = ["view", "write", "owner"]

    async def dep(
        project_id: str,
        user=Depends(get_current_user),
    ):
        from galaxyforge.storage import get_project, get_user_role

        project = get_project(project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        # Public view projects allow unauthenticated read access
        if project.public_view and min_role == "view":
            return project

        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required",
                headers={"WWW-Authenticate": "Bearer"},
            )

        role = get_user_role(user.id, project_id)
        if role is None:
            raise HTTPException(status_code=403, detail="Access denied")

        if ROLES_ORDER.index(role) < ROLES_ORDER.index(min_role):
            raise HTTPException(status_code=403, detail="Insufficient permissions")

        return project

    return dep
