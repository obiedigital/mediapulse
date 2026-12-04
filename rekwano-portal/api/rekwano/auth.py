"""Authentication and role-based access.

* Demo mode (DEMO_AUTH=true): `/api/auth/demo-login` issues short-lived HS256 tokens for the
  seeded demo personas, so the portal can be shown without an identity provider.
* SSO: set OIDC_ISSUER (and OIDC_AUDIENCE). Bearer tokens are then verified against the
  issuer's JWKS; roles and tenant come from the configured claims.
* Service access: `X-API-Key` for event ingestion. Keys are stored as SHA-256 hashes.

Every request is scoped to the principal's tenant. Area managers are also scoped to a city.
"""
from __future__ import annotations

import hashlib
import secrets
import time
from dataclasses import dataclass
from functools import lru_cache

import jwt
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import ApiKey

ROLES = ("ops_lead", "data_team", "area_manager", "admin")
PERMISSIONS = {
    "view": set(ROLES),
    "alerts:write": {"ops_lead", "area_manager", "admin"},
    "model:write": {"data_team", "admin"},
    "export": {"ops_lead", "data_team", "admin"},
    "admin": {"admin"},
    "events:write": {"service", "admin"},
}
ROLE_LABELS = {
    "ops_lead": "Ops lead", "data_team": "Product and data", "area_manager": "Area manager",
    "admin": "reKwano admin", "service": "Service key",
}


@dataclass
class Principal:
    user_id: str
    name: str
    role: str
    tenant_id: str
    scope_city: str | None = None

    def can(self, perm: str) -> bool:
        return self.role in PERMISSIONS.get(perm, set())

    def city(self, requested: str | None) -> str | None:
        """Apply city scoping: area managers only ever see their own city."""
        if self.scope_city:
            return self.scope_city
        return requested if requested and requested.lower() != "all" else None


def issue_token(user_id: str, name: str, role: str, tenant_id: str, scope_city: str | None,
                ttl_s: int = 12 * 3600) -> str:
    now = int(time.time())
    claims = {"sub": user_id, "name": name, "role": role, "tenant_id": tenant_id, "iat": now, "exp": now + ttl_s,
              "iss": "rekwano-demo"}
    if scope_city:
        claims["scope_city"] = scope_city
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


@lru_cache(maxsize=1)
def _jwks_client() -> jwt.PyJWKClient:
    import httpx

    conf = httpx.get(settings.oidc_issuer.rstrip("/") + "/.well-known/openid-configuration", timeout=5).json()
    return jwt.PyJWKClient(conf["jwks_uri"])


def decode_token(token: str) -> Principal:
    try:
        if settings.oidc_issuer:
            key = _jwks_client().get_signing_key_from_jwt(token).key
            c = jwt.decode(token, key, algorithms=["RS256", "ES256"], audience=settings.oidc_audience,
                           issuer=settings.oidc_issuer)
            roles = c.get(settings.oidc_roles_claim) or []
            roles = [roles] if isinstance(roles, str) else list(roles)
            role = next((r for r in ROLES if r in roles), None)
            tenant = c.get(settings.oidc_tenant_claim)
            if not role or not tenant:
                raise HTTPException(403, "Token has no reKwano role or tenant.")
            return Principal(c["sub"], c.get("name", c["sub"]), role, tenant, c.get("scope_city"))
        c = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], issuer="rekwano-demo")
        return Principal(c["sub"], c.get("name", c["sub"]), c["role"], c["tenant_id"], c.get("scope_city"))
    except jwt.PyJWTError as e:
        raise HTTPException(401, f"Invalid token: {e}") from e


def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def new_api_key() -> tuple[str, str, str]:
    raw = "rk_" + secrets.token_urlsafe(32)
    return raw, raw[:10], hash_key(raw)


def current_principal(request: Request, authorization: str | None = Header(default=None),
                      x_api_key: str | None = Header(default=None), db: Session = Depends(get_db)) -> Principal:
    p: Principal | None = None
    if authorization and authorization.lower().startswith("bearer "):
        p = decode_token(authorization.split(" ", 1)[1])
    elif x_api_key:
        row = db.execute(select(ApiKey).where(ApiKey.key_hash == hash_key(x_api_key),
                                              ApiKey.revoked_at.is_(None))).scalar_one_or_none()
        if not row:
            raise HTTPException(401, "Unknown or revoked API key.")
        p = Principal(f"key:{row.prefix}", row.name, "service", row.tenant_id)
    elif request.query_params.get("access_token"):  # for EventSource/download links
        p = decode_token(request.query_params["access_token"])
    if not p:
        raise HTTPException(401, "Sign in required.")
    request.state.principal = p
    return p


def require(perm: str):
    def dep(p: Principal = Depends(current_principal)) -> Principal:
        if not p.can(perm):
            raise HTTPException(403, f"Your role ({ROLE_LABELS.get(p.role, p.role)}) cannot do this.")
        return p

    return dep
