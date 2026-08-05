from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import ConversationMember


async def mark_conversation_read(
    db: AsyncSession,
    conversation_id: UUID,
    user_id: UUID,
    seq: int,
) -> int:
    result = await db.execute(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
    )
    member = result.scalar_one_or_none()
    if not member:
        return seq

    if seq > member.last_read_seq:
        member.last_read_seq = seq
        await db.commit()

    return member.last_read_seq
