"""forward, pin, archive, saved chat

Revision ID: 006
Revises: 005
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "006"
down_revision: Union[str, None] = "005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "conversation_members",
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "conversation_members",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.add_column("messages", sa.Column("forwarded_from_message_id", sa.String(length=36), nullable=True))
    op.add_column("messages", sa.Column("forwarded_from_conversation_id", sa.Uuid(), nullable=True))
    op.add_column("messages", sa.Column("forwarded_from_sender_name", sa.String(length=100), nullable=True))

    op.create_table(
        "pinned_messages",
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.String(length=36), nullable=False),
        sa.Column("pinned_by", sa.Uuid(), nullable=False),
        sa.Column(
            "pinned_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["pinned_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("conversation_id", "message_id"),
    )

    op.create_table(
        "saved_chats",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
        sa.UniqueConstraint("conversation_id"),
    )


def downgrade() -> None:
    op.drop_table("saved_chats")
    op.drop_table("pinned_messages")
    op.drop_column("messages", "forwarded_from_sender_name")
    op.drop_column("messages", "forwarded_from_conversation_id")
    op.drop_column("messages", "forwarded_from_message_id")
    op.drop_column("conversation_members", "archived_at")
    op.drop_column("conversation_members", "is_archived")
