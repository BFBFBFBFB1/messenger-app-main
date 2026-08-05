import asyncio
from uuid import UUID
from sqlalchemy import select
from app.core.database import async_session
from app.models.user import User
from app.services.conversations import list_user_conversations, archive_conversation, unarchive_conversation
from app.services.messages import forward_message, get_messages
from app.models.conversation import Message

async def main():
    async with async_session() as db:
        user = (await db.execute(select(User).limit(1))).scalar_one()
        items = await list_user_conversations(db, user.id, False)
        saved = next((c for c in items if c.type == "saved"), None)
        other = next((c for c in items if c.type != "saved"), None)
        print("saved:", saved.title if saved else None)
        print("other:", other.title if other else None, other.id if other else None)

        if other:
            await archive_conversation(db, other.id, user.id)
            items2 = await list_user_conversations(db, user.id, False)
            print("after archive non-archived list:", len(items2))
            items3 = await list_user_conversations(db, user.id, True)
            archived = [c for c in items3 if c.is_archived]
            print("archived in full list:", len(archived), [c.title for c in archived])

            await unarchive_conversation(db, other.id, user.id)

        if saved and other:
            msgs = await db.execute(
                select(Message).where(Message.conversation_id == other.id).limit(1)
            )
            msg = msgs.scalar_one_or_none()
            if msg:
                result = await forward_message(db, user, msg.id, [saved.id])
                print("forward ok:", len(result), result[0].content[:50] if result[0].content else "")

asyncio.run(main())
