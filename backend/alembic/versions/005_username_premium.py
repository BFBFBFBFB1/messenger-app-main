"""username change meta and premium catalog

Revision ID: 005
Revises: 004
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "005"
down_revision: Union[str, None] = "004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("username_changed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("username_change_count", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "premium_username_catalog",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("username", sa.String(length=50), nullable=False),
        sa.Column("price_stars", sa.Integer(), nullable=False),
        sa.Column("tier", sa.String(length=20), nullable=False, server_default="standard"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="available"),
        sa.Column("purchased_by", sa.Uuid(), nullable=True),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["purchased_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("username"),
    )
    op.create_index("ix_premium_username_catalog_status", "premium_username_catalog", ["status"])


def downgrade() -> None:
    op.drop_index("ix_premium_username_catalog_status", table_name="premium_username_catalog")
    op.drop_table("premium_username_catalog")
    op.drop_column("users", "username_change_count")
    op.drop_column("users", "username_changed_at")
