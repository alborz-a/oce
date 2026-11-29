"""Imported Mizito letters (metadata.source=mizito-export) are visible only to IMPORTED_LETTER_VIEWERS.

In-memory SQLite and ORM-level calls only (no network, no PostgreSQL), like test_letter_unread.py.
"""

from __future__ import annotations

import asyncio
import uuid
from contextlib import contextmanager

from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.modules.correspondence.models import (
    IMPORTED_LETTER_VIEWERS,
    Correspondence,
    CorrespondenceLetterRead,
    CorrespondenceLetterRecipient,
    letter_viewer,
)
from app.modules.correspondence.repository import CorrespondenceRepository

ALICE = uuid.uuid4()
BOB = uuid.uuid4()  # project member, not an imported-letter viewer
OTHER = uuid.uuid4()  # sender of the imported letter
PROJECT = uuid.uuid4()
ARASH = next(iter(IMPORTED_LETTER_VIEWERS))  # first configured viewer
ALL_REFS = {"COR-001", "COR-002", "COR-003"}


async def _make_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Correspondence.__table__.create)
        await conn.run_sync(CorrespondenceLetterRecipient.__table__.create)
        await conn.run_sync(CorrespondenceLetterRead.__table__.create)
    return engine, async_sessionmaker(engine, expire_on_commit=False)


async def _seed(factory):
    """COR-001 imported (other sender), COR-002 normal source, COR-003 metadata {}."""
    specs = [
        ("COR-001", {"source": "mizito-export"}, OTHER),
        ("COR-002", {"source": "oce"}, ALICE),
        ("COR-003", {}, ALICE),
    ]
    ids = {}
    async with factory() as s:
        for ref, meta, sender in specs:
            letter = Correspondence(
                project_id=PROJECT,
                reference_number=ref,
                direction="incoming",
                subject=f"subject {ref}",
                correspondence_type="letter",
                created_by=str(sender),
                sender_user_id=sender,
                metadata_=meta,
            )
            s.add(letter)
            await s.flush()
            s.add(CorrespondenceLetterRecipient(letter_id=letter.id, user_id=BOB, kind="to"))
            ids[ref] = letter.id
        await s.commit()
    return ids


@contextmanager
def _viewer(value):
    token = letter_viewer.set(value)
    try:
        yield
    finally:
        letter_viewer.reset(token)


async def _refs(factory) -> set[str]:
    async with factory() as s:
        return set((await s.execute(select(Correspondence.reference_number))).scalars().all())


async def _check_hidden_view(factory, ids, expect_visible: set[str]):
    """Every read path must agree on which letters are visible."""
    assert await _refs(factory) == expect_visible

    async with factory() as s:
        got = await s.get(Correspondence, ids["COR-001"])
        assert (got is not None) == ("COR-001" in expect_visible)
        assert (await s.get(Correspondence, ids["COR-002"])) is not None

    async with factory() as s:
        count = (await s.execute(select(func.count(Correspondence.id)))).scalar_one()
        assert count == len(expect_visible)

    async with factory() as s:
        joined = set(
            (
                await s.execute(
                    select(Correspondence.reference_number).join(
                        CorrespondenceLetterRecipient,
                        CorrespondenceLetterRecipient.letter_id == Correspondence.id,
                    )
                )
            )
            .scalars()
            .all()
        )
        assert joined == expect_visible

    async with factory() as s:
        items, total = await CorrespondenceRepository(s).list_for_project(PROJECT)
        assert {x.reference_number for x in items} == expect_visible
        assert total == len(expect_visible)


async def test_imported_hidden_from_unset_and_other_viewer():
    engine, factory = await _make_db()
    try:
        ids = await _seed(factory)
        for viewer in (None, str(BOB)):
            with _viewer(viewer):
                await _check_hidden_view(factory, ids, {"COR-002", "COR-003"})
    finally:
        await engine.dispose()


async def test_configured_viewer_sees_all_letters():
    engine, factory = await _make_db()
    try:
        ids = await _seed(factory)
        with _viewer(ARASH):
            await _check_hidden_view(factory, ids, ALL_REFS)
    finally:
        await engine.dispose()


async def test_next_reference_number_counts_hidden_imported_letter():
    engine, factory = await _make_db()
    try:
        await _seed(factory)
        for viewer in (None, str(BOB), ARASH):
            with _viewer(viewer):
                async with factory() as s:
                    nxt = await CorrespondenceRepository(s).next_reference_number(PROJECT)
                assert nxt == "COR-004"
    finally:
        await engine.dispose()


async def test_viewer_set_in_async_dependency_reaches_endpoint():
    engine, factory = await _make_db()
    try:
        await _seed(factory)
        app = FastAPI()

        async def as_arash():
            letter_viewer.set(ARASH)

        async def count_visible():
            async with factory() as s:
                n = (await s.execute(select(func.count(Correspondence.id)))).scalar_one()
            return {"n": n}

        @app.get("/plain")
        async def plain(result=Depends(count_visible)):
            return result

        @app.get("/as-arash", dependencies=[Depends(as_arash)])
        async def arash(result=Depends(count_visible)):
            return result

        async def call(path):
            # Own task: the ContextVar set by the dependency must not leak into the test context.
            async def _go():
                transport = ASGITransport(app=app)
                async with AsyncClient(transport=transport, base_url="http://test") as client:
                    return (await client.get(path)).json()

            return await asyncio.create_task(_go())

        assert await call("/plain") == {"n": 2}
        assert await call("/as-arash") == {"n": 3}
    finally:
        await engine.dispose()
