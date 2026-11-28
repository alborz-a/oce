# DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
"""Team chat REST + WebSocket.

REST (mounted at ``/api/v1/team-chat/``):
    GET   rooms/                       caller's rooms with unread counts
    GET   rooms/project/{project_id}/  get or create the project room (project members and admins)
    POST  rooms/                       create a group or a direct room
    GET   rooms/{id}/messages/         ?before=<message id>&limit<=100, oldest first
    POST  rooms/{id}/messages/         text, reply_to_id, document_ids, mentions
    PATCH messages/{id}                author only
    POST  rooms/{id}/read/
    POST  import/                      admin only, idempotent on source_id
WebSocket ``ws/`` (first frame ``{"type":"auth","token":...}`` like global_presence):
    client -> {"type":"subscribe","room_ids":[...]} | {"type":"ping"}
    server -> {"event":"ready"} | message.created | message.edited | room.read | pong
"""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.core.ws_auth import refuse_socket, resolve_socket_token
from app.database import async_session_factory
from app.dependencies import CurrentUserId, CurrentUserPayload, RequirePermission, SessionDep, decode_access_token
from app.core.project_roles import get_project_caps
from app.modules.team_chat.hub import chat_hub
from app.modules.team_chat.schemas import (
    ColleagueResponse,
    ImportRequest,
    ImportResult,
    MessageCreate,
    MessageEdit,
    MessageResponse,
    ReactionToggle,
    RoomCreate,
    RoomResponse,
)
from app.modules.team_chat.caption import CAPTION_ERROR, caption_ok
from app.modules.team_chat.service import TeamChatService

router = APIRouter(tags=["team_chat"])
logger = logging.getLogger(__name__)


def _svc(session: SessionDep) -> TeamChatService:
    return TeamChatService(session)


def _room_response(r: dict[str, Any]) -> RoomResponse:
    return RoomResponse(**r)


@router.get("/rooms/", response_model=list[RoomResponse], dependencies=[Depends(RequirePermission("team_chat.read"))])
async def list_rooms(user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)) -> list[RoomResponse]:
    return [_room_response(r) for r in await svc.list_rooms(uuid.UUID(str(user_id)))]


@router.get(
    "/colleagues/",
    response_model=list[ColleagueResponse],
    dependencies=[Depends(RequirePermission("team_chat.read"))],
)
async def list_colleagues(
    user_id: CurrentUserId,
    payload: CurrentUserPayload,
    project_id: uuid.UUID | None = Query(default=None),
    svc: TeamChatService = Depends(_svc),
) -> list[ColleagueResponse]:
    return await svc.list_colleagues(uuid.UUID(str(user_id)), payload, project_id)


@router.get(
    "/rooms/project/{project_id}/",
    response_model=RoomResponse,
    dependencies=[Depends(RequirePermission("team_chat.read"))],
)
async def project_room(
    project_id: uuid.UUID,
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    svc: TeamChatService = Depends(_svc),
) -> RoomResponse:
    if payload and payload.get("role") != "admin":
        caps = await get_project_caps(session, user_id, project_id)
        if "chat.read" not in caps:
            raise HTTPException(
                status_code=403,
                detail="project_capability_required:chat.read",
            )
    info = await svc.project_room_info(project_id, uuid.UUID(str(user_id)))
    return RoomResponse(**info)


@router.post(
    "/rooms/",
    response_model=RoomResponse,
    status_code=201,
    dependencies=[Depends(RequirePermission("team_chat.create"))],
)
async def create_room(body: RoomCreate, user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)) -> RoomResponse:
    room = await svc.create_room(body.kind, body.name, body.member_ids, uuid.UUID(str(user_id)))
    return RoomResponse(id=room.id, kind=room.kind, name=room.name, member_ids=body.member_ids)


@router.get(
    "/rooms/{room_id}/messages/",
    response_model=list[MessageResponse],
    dependencies=[Depends(RequirePermission("team_chat.read"))],
)
async def list_messages(
    room_id: uuid.UUID,
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    before: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    svc: TeamChatService = Depends(_svc),
) -> list[MessageResponse]:
    if payload and payload.get("role") != "admin":
        room = await svc.get_room(room_id)
        if room and room.project_id:
            caps = await get_project_caps(session, user_id, room.project_id)
            if "chat.read" not in caps:
                raise HTTPException(
                    status_code=403,
                    detail="project_capability_required:chat.read",
                )
    rows = await svc.list_messages(room_id, uuid.UUID(str(user_id)), before, limit)
    return [MessageResponse(**r) for r in rows]


@router.get(
    "/messages/search/",
    response_model=list[MessageResponse],
    dependencies=[Depends(RequirePermission("team_chat.read"))],
)
async def search_messages(
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    q: str = Query(min_length=2, max_length=200),
    offset: int = Query(default=0, ge=0, le=5000),
    limit: int = Query(default=20, ge=1, le=100),
    svc: TeamChatService = Depends(_svc),
) -> list[MessageResponse]:
    """Text search across every room the caller can read (company, project, group, direct)."""
    uid = uuid.UUID(str(user_id))
    rooms = await svc.visible_rooms(uid)
    if payload and payload.get("role") != "admin":
        for pid in {p for p in rooms.values() if p}:
            if "chat.read" not in await get_project_caps(session, user_id, pid):
                rooms = {r: p for r, p in rooms.items() if p != pid}
    rows = await svc.search_messages(list(rooms), q.strip(), offset, limit)
    return [MessageResponse(**r) for r in rows]


@router.post(
    "/rooms/{room_id}/messages/",
    response_model=MessageResponse,
    status_code=201,
    dependencies=[Depends(RequirePermission("team_chat.create"))],
)
async def post_message(
    room_id: uuid.UUID,
    body: MessageCreate,
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    svc: TeamChatService = Depends(_svc),
) -> MessageResponse:
    room = await svc.require_access(room_id, uuid.UUID(str(user_id)))
    if payload and payload.get("role") != "admin" and room.project_id:
        caps = await get_project_caps(session, user_id, room.project_id)
        if "chat.write" not in caps:
            raise HTTPException(
                status_code=403,
                detail="project_capability_required:chat.write",
            )
    # Users only: import_history/bots do not pass here. DM and company rooms stay caption-free.
    if body.document_ids and room.kind in ("project", "group") and not caption_ok(body.text):
        raise HTTPException(status_code=422, detail=CAPTION_ERROR)
    row = await svc.post_message(
        room_id,
        uuid.UUID(str(user_id)),
        body.text,
        body.reply_to_id,
        body.document_ids,
        body.mentions,
        metadata=body.metadata,
    )
    return MessageResponse(**row)


@router.post(
    "/rooms/{room_id}/files/",
    status_code=201,
    dependencies=[Depends(RequirePermission("team_chat.create"))],
)
async def upload_room_file(
    room_id: uuid.UUID,
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    category: str = Query(default="other", max_length=40),
    file: UploadFile = File(...),
    svc: TeamChatService = Depends(_svc),
) -> dict[str, Any]:
    """Send-a-file step 1: store the file for a room the caller belongs to (own project, else MZ-GENERAL).

    Authorised by ROOM access only; the caller needs no membership of the storing project.
    The returned ``id`` goes into ``document_ids`` of ``POST rooms/{id}/messages/``.
    """
    from app.core.rate_limiter import upload_limiter
    from app.modules.documents.service import DocumentService

    uid = uuid.UUID(str(user_id))
    room = await svc.require_access(room_id, uid)
    if payload and payload.get("role") != "admin" and room.project_id:
        if "chat.write" not in await get_project_caps(session, user_id, room.project_id):
            raise HTTPException(status_code=403, detail="project_capability_required:chat.write")
    allowed, _ = upload_limiter.is_allowed(str(user_id))
    if not allowed:
        raise HTTPException(status_code=429, detail="Too many uploads", headers={"Retry-After": "60"})
    project_id = await svc.upload_project_id(room)
    doc = await DocumentService(session).upload_document(project_id, file, category, str(user_id), shrink_images=True)
    return {"id": doc.id, "name": doc.name, "mime_type": doc.mime_type, "size": doc.file_size, "project_id": doc.project_id}


@router.get("/files/{document_id}/", dependencies=[Depends(RequirePermission("team_chat.read"))])
async def get_room_file(
    document_id: uuid.UUID,
    user_id: CurrentUserId,
    session: SessionDep,
    svc: TeamChatService = Depends(_svc),
):  # type: ignore[no-untyped-def]
    """Send-a-file step 3: read a chat file. Allowed only through a room the caller can access (404 otherwise)."""
    from app.modules.documents.router import serve_document_file
    from app.modules.documents.service import DocumentService

    if not await svc.can_read_document(document_id, uuid.UUID(str(user_id))):
        raise HTTPException(status_code=404, detail="File not found")
    return await serve_document_file(await DocumentService(session).get_document(document_id))


@router.patch(
    "/messages/{message_id}",
    response_model=MessageResponse,
    dependencies=[Depends(RequirePermission("team_chat.update"))],
)
async def edit_message(
    message_id: uuid.UUID, body: MessageEdit, user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)
) -> MessageResponse:
    return MessageResponse(**await svc.edit_message(message_id, uuid.UUID(str(user_id)), body.text))


@router.delete(
    "/messages/{message_id}",
    status_code=204,
    dependencies=[Depends(RequirePermission("team_chat.update"))],
)
async def delete_message(message_id: uuid.UUID, user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)) -> None:
    await svc.delete_message(message_id, uuid.UUID(str(user_id)))


@router.post(
    "/messages/{message_id}/reactions/",
    response_model=MessageResponse,
    dependencies=[Depends(RequirePermission("team_chat.read"))],
)
async def toggle_reaction(
    message_id: uuid.UUID,
    body: ReactionToggle,
    user_id: CurrentUserId,
    session: SessionDep,
    payload: CurrentUserPayload,
    svc: TeamChatService = Depends(_svc),
) -> MessageResponse:
    uid = uuid.UUID(str(user_id))
    msg = await svc.get_message(message_id)
    room = await svc.require_access(msg.room_id, uid)
    if payload and payload.get("role") != "admin" and room.project_id:
        caps = await get_project_caps(session, user_id, room.project_id)
        if "chat.write" not in caps:
            raise HTTPException(
                status_code=403,
                detail="project_capability_required:chat.write",
            )
    return MessageResponse(**await svc.toggle_reaction(message_id, uid, body.emoji))


@router.post("/rooms/{room_id}/read/", status_code=204, dependencies=[Depends(RequirePermission("team_chat.read"))])
async def mark_read(room_id: uuid.UUID, user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)) -> None:
    await svc.mark_read(room_id, uuid.UUID(str(user_id)))


@router.post(
    "/import/",
    response_model=ImportResult,
    dependencies=[Depends(RequirePermission("team_chat.import"))],
)
async def import_history(body: ImportRequest, user_id: CurrentUserId, svc: TeamChatService = Depends(_svc)) -> ImportResult:
    """Admin only. Bulk upsert of rooms and messages with explicit authors and dates; idempotent on ``source_id``."""
    return await svc.import_history(body, uuid.UUID(str(user_id)))


# ── WebSocket ────────────────────────────────────────────────────────────────


async def _authenticate(token: str | None) -> uuid.UUID | None:
    if not token:
        return None
    try:
        payload = decode_access_token(token, get_settings())
        from app.dependencies import verify_user_exists_and_active

        await verify_user_exists_and_active(payload["sub"], issued_at=payload.get("iat"), session_id=payload.get("sid"))
        return uuid.UUID(str(payload["sub"]))
    except (HTTPException, ValueError, KeyError):
        return None


async def _allowed_rooms(user_id: uuid.UUID, wanted: list[str] | None) -> set[uuid.UUID]:
    async with async_session_factory() as sess:
        svc = TeamChatService(sess)
        if wanted is None:
            return {r["id"] for r in await svc.list_rooms(user_id)}
        ok: set[uuid.UUID] = set()
        for raw in wanted[:500]:
            try:
                rid = uuid.UUID(str(raw))
                room = await svc.get_room(rid)
            except (ValueError, HTTPException):
                continue
            if await svc.can_access(room, user_id):
                ok.add(rid)
        return ok


@router.websocket("/ws/")
async def team_chat_ws(websocket: WebSocket, token: str | None = Query(default=None)) -> None:
    token, accepted = await resolve_socket_token(websocket, token)
    user_id = await _authenticate(token)
    if user_id is None:
        await refuse_socket(websocket, code=1008, reason="unauthenticated")
        return
    if not accepted:
        await websocket.accept()
    await chat_hub.join(websocket, user_id)
    try:
        await chat_hub.subscribe(websocket, await _allowed_rooms(user_id, None))
        await websocket.send_json({"event": "ready"})
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break
            raw = message.get("text")
            if raw is None:
                continue
            if raw == "ping":
                await websocket.send_json({"event": "pong"})
                continue
            try:
                data = json.loads(raw)
            except (json.JSONDecodeError, TypeError):
                continue
            if not isinstance(data, dict):
                continue
            if data.get("type") == "subscribe" and isinstance(data.get("room_ids"), list):
                await chat_hub.subscribe(websocket, await _allowed_rooms(user_id, data["room_ids"]))
            elif data.get("type") == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("team_chat websocket crashed")
    finally:
        await chat_hub.leave(websocket)


