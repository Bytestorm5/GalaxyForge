from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from galaxyforge.storage import (
    add_project_member,
    create_project,
    delete_project as delete_project_store,
    get_project,
    get_user_by_username,
    get_user_role,
    list_project_members,
    list_projects_for_user,
    remove_project_member,
    update_project as update_project_store,
)

from ..dependencies import get_current_user, require_auth, require_project_access

router = APIRouter(prefix="/api/projects", tags=["projects"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class CreateProjectRequest(BaseModel):
    name: str
    public_view: bool = False


class UpdateProjectRequest(BaseModel):
    name: Optional[str] = None
    public_view: Optional[bool] = None


class AddMemberRequest(BaseModel):
    username: str
    role: str  # 'write' | 'view'


class ProjectResponse(BaseModel):
    id: str
    name: str
    owner_id: str
    public_view: bool
    role: Optional[str] = None


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("", response_model=List[ProjectResponse])
def list_projects(user=Depends(require_auth)):
    projects = list_projects_for_user(user.id)
    result = []
    for p in projects:
        role = get_user_role(user.id, p.id)
        result.append(ProjectResponse(
            id=p.id,
            name=p.name,
            owner_id=p.owner_id,
            public_view=p.public_view,
            role=role,
        ))
    return result


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project_route(payload: CreateProjectRequest, user=Depends(require_auth)):
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Project name cannot be empty")
    project = create_project(
        owner_id=user.id,
        name=payload.name.strip(),
        public_view=payload.public_view,
    )
    return ProjectResponse(
        id=project.id,
        name=project.name,
        owner_id=project.owner_id,
        public_view=project.public_view,
        role="owner",
    )


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project_route(project_id: str, user=Depends(get_current_user)):
    project = get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    role = get_user_role(user.id, project_id) if user else None

    if not project.public_view and role is None:
        raise HTTPException(status_code=403, detail="Access denied")

    return ProjectResponse(
        id=project.id,
        name=project.name,
        owner_id=project.owner_id,
        public_view=project.public_view,
        role=role,
    )


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project_route(
    project_id: str,
    payload: UpdateProjectRequest,
    project=Depends(require_project_access("owner")),
    user=Depends(require_auth),
):
    update_project_store(
        project_id,
        name=payload.name,
        public_view=payload.public_view,
    )
    updated = get_project(project_id)
    return ProjectResponse(
        id=updated.id,
        name=updated.name,
        owner_id=updated.owner_id,
        public_view=updated.public_view,
        role="owner",
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_route(
    project_id: str,
    project=Depends(require_project_access("owner")),
    user=Depends(require_auth),
):
    delete_project_store(project_id)


@router.get("/{project_id}/members")
def get_members(
    project_id: str,
    project=Depends(require_project_access("view")),
):
    return list_project_members(project_id)


@router.post("/{project_id}/members", status_code=status.HTTP_201_CREATED)
def add_member(
    project_id: str,
    payload: AddMemberRequest,
    project=Depends(require_project_access("owner")),
    user=Depends(require_auth),
):
    if payload.role not in ("write", "view"):
        raise HTTPException(status_code=400, detail="Role must be 'write' or 'view'")
    target = get_user_by_username(payload.username.strip())
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    add_project_member(project_id, target.id, payload.role)
    return {"ok": True, "user_id": target.id, "username": target.username, "role": payload.role}


@router.delete("/{project_id}/members/{target_user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(
    project_id: str,
    target_user_id: str,
    project=Depends(require_project_access("owner")),
    user=Depends(require_auth),
):
    if target_user_id == project.owner_id:
        raise HTTPException(status_code=400, detail="Cannot remove the project owner")
    remove_project_member(project_id, target_user_id)
