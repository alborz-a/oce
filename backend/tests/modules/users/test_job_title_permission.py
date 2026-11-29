"""Integration tests for ``PATCH /api/v1/users/{user_id}/job-title``.

Managers may set the organisational position of a user; editors and viewers
get 403. The value must persist and be readable back.

Run: pytest backend/tests/modules/users/test_job_title_permission.py -v
"""

import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import update

from app.main import create_app

PASSWORD = "JobTitle12345"


@pytest_asyncio.fixture
async def client():
    """Boot the full app once per test (lifespan = module discovery)."""
    app = create_app()
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            yield ac


async def _force_set_role(email: str, role: str) -> None:
    """Set role and the explicit restricted-mode opt-out.

    Every non-admin is restricted by default (app/core/restricted_mode.py) and
    ``users/{id}/job-title`` is not in its allowlist, so without the opt-out the
    403 would come from the restricted gate, not from ``users.set_job_title``.
    """
    from app.database import async_session_factory
    from app.modules.users.models import User

    async with async_session_factory() as session:
        await session.execute(
            update(User)
            .where(User.email == email.lower())
            .values(role=role, is_active=True, metadata_={"restricted_project_mode": False})
        )
        await session.commit()


async def _user(client: AsyncClient, role: str) -> tuple[str, dict[str, str]]:
    """Register a user, force its role, log in. Return (user_id, auth headers)."""
    tag = uuid.uuid4().hex[:8]
    email = f"jobtitle-{tag}@prefs.io"
    reg = await client.post(
        "/api/v1/users/auth/register",
        json={"email": email, "password": PASSWORD, "full_name": f"Job Title {tag}", "role": role},
    )
    assert reg.status_code in (200, 201), reg.text
    user_id = reg.json()["id"]
    await _force_set_role(email, role)
    login = await client.post("/api/v1/users/auth/login", json={"email": email, "password": PASSWORD})
    return user_id, {"Authorization": f"Bearer {login.json().get('access_token', '')}"}


@pytest.mark.asyncio
async def test_manager_sets_job_title_and_it_persists(client):
    """A manager gets 200 and the job title is stored for the target user."""
    target_id, _ = await _user(client, "viewer")
    _, manager_headers = await _user(client, "manager")
    url = f"/api/v1/users/{target_id}/job-title"

    resp = await client.patch(url, headers=manager_headers, json={"job_title": "سرپرست پروژه"})
    assert resp.status_code == 200, resp.text

    got = await client.get(f"/api/v1/users/{target_id}", headers=manager_headers)
    assert got.status_code == 200, got.text
    assert "سرپرست پروژه" in got.text


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["editor", "viewer"])
async def test_non_manager_gets_403(client, role):
    """Editors and viewers cannot change another user's job title."""
    target_id, _ = await _user(client, "viewer")
    _, headers = await _user(client, role)

    resp = await client.patch(
        f"/api/v1/users/{target_id}/job-title", headers=headers, json={"job_title": "hacked"}
    )
    assert resp.status_code == 403, resp.text
