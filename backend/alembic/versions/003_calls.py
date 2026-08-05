"""calls and user call settings

Revision ID: 003
Revises: 002
Create Date: 2026-08-04

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "003"
down_revision: Union[str, None] = "002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("call_availability", sa.String(length=20), nullable=False, server_default="everyone"),
    )
    op.add_column(
        "users",
        sa.Column("do_not_disturb_until", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "calls",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=True),
        sa.Column("caller_id", sa.Uuid(), nullable=False),
        sa.Column("callee_id", sa.Uuid(), nullable=False),
        sa.Column("call_type", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_sec", sa.Integer(), nullable=True),
        sa.Column("end_reason", sa.String(length=100), nullable=True),
        sa.Column("instant_token", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(["callee_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["caller_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_calls_callee_id"), "calls", ["callee_id"], unique=False)
    op.create_index(op.f("ix_calls_caller_id"), "calls", ["caller_id"], unique=False)
    op.create_index(op.f("ix_calls_conversation_id"), "calls", ["conversation_id"], unique=False)
    op.create_index(op.f("ix_calls_instant_token"), "calls", ["instant_token"], unique=True)

    op.create_table(
        "instant_call_rooms",
        sa.Column("token", sa.String(length=64), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("call_type", sa.String(length=20), nullable=False),
        sa.Column("peer_a_id", sa.Uuid(), nullable=True),
        sa.Column("peer_b_id", sa.Uuid(), nullable=True),
        sa.Column("conversation_id", sa.Uuid(), nullable=True),
        sa.Column("call_id", sa.Uuid(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["call_id"], ["calls.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["peer_a_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["peer_b_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("token"),
    )


def downgrade() -> None:
    op.drop_table("instant_call_rooms")
    op.drop_index(op.f("ix_calls_instant_token"), table_name="calls")
    op.drop_index(op.f("ix_calls_conversation_id"), table_name="calls")
    op.drop_index(op.f("ix_calls_caller_id"), table_name="calls")
    op.drop_index(op.f("ix_calls_callee_id"), table_name="calls")
    op.drop_table("calls")
    op.drop_column("users", "do_not_disturb_until")
    op.drop_column("users", "call_availability")
