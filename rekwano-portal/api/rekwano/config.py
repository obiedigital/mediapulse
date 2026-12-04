"""Runtime configuration, read from environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'rekwano.db'}")
    redis_url: str | None = os.getenv("REDIS_URL") or None
    model_dir: Path = Path(os.getenv("MODEL_DIR", str(BASE_DIR / "models")))
    # Auth. In demo mode the API issues its own tokens for the demo personas.
    # Set OIDC_ISSUER (and OIDC_AUDIENCE) to validate tokens from an SSO provider instead.
    demo_auth: bool = _bool("DEMO_AUTH", True)
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-only-change-me-0123456789abcdef")
    oidc_issuer: str | None = os.getenv("OIDC_ISSUER") or None
    oidc_audience: str | None = os.getenv("OIDC_AUDIENCE") or None
    oidc_roles_claim: str = os.getenv("OIDC_ROLES_CLAIM", "roles")
    oidc_tenant_claim: str = os.getenv("OIDC_TENANT_CLAIM", "tenant_id")
    cors_origins: list[str] = field(
        default_factory=lambda: os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    )
    # Feature flags
    flag_maxit_embed: bool = _bool("FLAG_MAXIT_EMBED", True)


settings = Settings()
