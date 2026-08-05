import asyncio
from sqlalchemy import select, text
from app.core.database import async_session
from app.models.conversation import SavedChat, Conversation, ConversationMember
from app.models.user import User
from app.services.conversations import list_user_conversations, get_or_create_saved_chat

async def main():
    async with async_session() as db:
        r = await db.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))
        tables = [x[0] for x in r.all()]
        print("saved_chats table:", "saved_chats" in tables)
        r2 = await db.execute(text("PRAGMA table_info(conversation_members)"))
        cols = [x[1] for x in r2.all()]
        print("is_archived col:", "is_archived" in cols)

        users = await db.execute(select(User).limit(1))
        user = users.scalar_one_or_none()
        if user:
            print("user:", user.email)
            conv = await get_or_create_saved_chat(db, user)
            print("saved conv:", conv.id, conv.type)
            items = await list_user_conversations(db, user.id, False)
            print("list count:", len(items))
            for i in items:
                print(f"  - {i.type} {i.title} archived={i.is_archived}")

asyncio.run(main())
