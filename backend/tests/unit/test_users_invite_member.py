"""Narrow member-invite right: role is never elevated, mobile or e-mail login, duplicates refused."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from app.modules.users.router import has_invite_right
from app.modules.users.schemas import MemberInviteRequest
from app.modules.users.service import UserService


def _service(*, taken: bool = False) -> UserService:
    service = UserService.__new__(UserService)
    service.user_repo = SimpleNamespace(
        email_exists=AsyncMock(return_value=taken),
        get_by_mobile=AsyncMock(return_value=[]),
        create=AsyncMock(side_effect=lambda user: user),
    )
    return service


def test_right_needs_full_access_on_the_users_module() -> None:
    meta = lambda level: SimpleNamespace(metadata_={"module_access": {"users": {"access": level}}})
    assert has_invite_right(meta("full"))
    assert not has_invite_right(meta("edit"))
    assert not has_invite_right(SimpleNamespace(metadata_=None))


@pytest.mark.parametrize(("guest", "role"), [(False, "editor"), (True, "viewer")])
async def test_mobile_invite_creates_a_restricted_account(guest: bool, role: str) -> None:
    user = await _service().invite_member(
        MemberInviteRequest(full_name="کاربر تازه", identifier="۰۹۱۲۱۲۳۴۵۶۷", is_guest=guest), invited_by="x"
    )
    assert (user.role, user.mobile) == (role, "09121234567")
    assert user.metadata_["restricted_project_mode"] is True


@pytest.mark.parametrize(("identifier", "taken", "code"), [("nonsense", False, 422), ("a@royalstars.co", True, 409)])
async def test_bad_or_taken_identifier_is_refused(identifier: str, taken: bool, code: int) -> None:
    with pytest.raises(HTTPException) as err:
        await _service(taken=taken).invite_member(
            MemberInviteRequest(full_name="کاربر تازه", identifier=identifier), invited_by="x"
        )
    assert err.value.status_code == code


def test_role_cannot_be_chosen() -> None:
    with pytest.raises(ValueError, match="role"):
        MemberInviteRequest(full_name="a", identifier="a@royalstars.co", role="admin")


def test_restricted_mode_lets_the_invite_call_through():
    from app.core.restricted_mode import is_path_allowed

    assert is_path_allowed("POST", "/api/v1/users/invite-member/")
    assert not is_path_allowed("GET", "/api/v1/users/invite-member/")
