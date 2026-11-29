"""Attachment upload answers with CorrespondenceResponse; mailbox letters have no project."""

import uuid
from datetime import UTC, datetime
from types import SimpleNamespace

from app.modules.correspondence.router import _to_response


def test_mailbox_letter_without_project_serialises():
    now = datetime.now(UTC)
    letter = SimpleNamespace(
        id=uuid.uuid4(), project_id=None, reference_number="L-1", direction="outgoing", subject="s",
        from_contact_id=None, to_contact_ids=[], date_sent=None, date_received=None,
        correspondence_type="letter", linked_document_ids=[], linked_transmittal_id=None, linked_rfi_id=None,
        status="open", response_required_by=None, contract_clause_ref=None, notes=None, created_by=None,
        attachments=["correspondence/attachments/a.pdf"], metadata_={}, created_at=now, updated_at=now,
    )
    assert _to_response(letter).project_id is None
