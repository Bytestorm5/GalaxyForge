from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, EmailStr

from galaxyforge.auth import create_access_token, hash_password, verify_password
from galaxyforge.storage import create_user, get_user_by_username

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    username: str
    email: str
    password: str


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    token: str
    user_id: str
    username: str


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest):
    if len(payload.username.strip()) < 2:
        raise HTTPException(status_code=400, detail="Username must be at least 2 characters")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    existing = get_user_by_username(payload.username.strip())
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")

    hashed = hash_password(payload.password)
    user = create_user(
        username=payload.username.strip(),
        email=payload.email.strip().lower(),
        hashed_password=hashed,
    )
    token = create_access_token({"sub": user.id})
    return TokenResponse(token=token, user_id=user.id, username=user.username)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    user = get_user_by_username(payload.username.strip())
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token({"sub": user.id})
    return TokenResponse(token=token, user_id=user.id, username=user.username)
