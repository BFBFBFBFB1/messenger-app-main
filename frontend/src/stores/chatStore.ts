import { create } from "zustand";
import { api } from "../api/client";
import type { User } from "../types/user";
import type {
  ConversationDetail,
  ConversationListItem,
  Message,
  WSConnectionStatus,
} from "../types/chat";

interface ChatState {
  conversations: ConversationListItem[];
  activeConversationId: string | null;
  activeConversation: ConversationDetail | null;
  messages: Record<string, Message[]>;
  onlineUsers: Set<string>;
  typingUsers: Record<string, Set<string>>;
  readReceipts: Record<string, Record<string, number>>;
  wsStatus: WSConnectionStatus;
  loading: boolean;
  error: string | null;
  showNewChat: boolean;
  showNewGroup: boolean;
  showGroupSettings: boolean;
  showArchived: boolean;
  pinnedMessages: Record<string, Message[]>;

  setWsStatus: (status: WSConnectionStatus) => void;
  fetchConversations: (includeArchived?: boolean) => Promise<void>;
  selectConversation: (id: string, sendWs?: (d: object) => void) => Promise<void>;
  setActiveConversation: (id: string | null) => void;
  setShowNewChat: (show: boolean) => void;
  setShowNewGroup: (show: boolean) => void;
  setShowGroupSettings: (show: boolean) => void;
  setShowArchived: (show: boolean) => void;
  startDirectChat: (userId: string, sendWs?: (d: object) => void) => Promise<void>;
  startGroupChat: (name: string, memberIds: string[], sendWs?: (d: object) => void) => Promise<void>;
  addGroupMember: (userId: string) => Promise<void>;
  removeGroupMember: (userId: string) => Promise<void>;
  leaveGroup: (userId: string) => Promise<void>;
  addMessage: (message: Message) => void;
  syncMessages: (conversationId: string, newMessages: Message[]) => void;
  updateConversationPreview: (message: Message) => void;
  sendMessage: (content: string, sendWs: (data: object) => void, user: User) => string;
  sendGifMessage: (
    url: string,
    title: string,
    sendWs: (data: object) => void,
    user: User,
  ) => string;
  sendFileMessage: (
    file: File,
    sendWs: (data: object) => void,
    user: User,
  ) => Promise<string>;
  confirmMessage: (clientMsgId: string, messageId: string, seq: number) => void;
  failMessage: (clientMsgId: string) => void;
  markAsRead: (conversationId: string, seq: number, sendWs: (d: object) => void) => void;
  setUserOnline: (userId: string, online: boolean) => void;
  setPresenceSnapshot: (userIds: string[]) => void;
  setTyping: (conversationId: string, userId: string, isTyping: boolean) => void;
  setReadReceipt: (conversationId: string, userId: string, seq: number) => void;
  onWsReconnect: (sendWs: (d: object) => void) => void;
  notifyTyping: (sendWs: (d: object) => void) => void;
  stopTyping: (sendWs: (d: object) => void) => void;
  editMessage: (messageId: string, content: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  applyMessageUpdate: (message: Message) => void;
  removeMessageFromList: (conversationId: string, messageId: string) => void;
  forwardMessage: (messageId: string, conversationIds: string[]) => Promise<Message[]>;
  pinMessage: (conversationId: string, messageId: string) => Promise<void>;
  unpinMessage: (conversationId: string, messageId: string) => Promise<void>;
  fetchPinnedMessages: (conversationId: string) => Promise<void>;
  archiveConversation: (conversationId: string) => Promise<void>;
  unarchiveConversation: (conversationId: string) => Promise<void>;
  applyPinMessage: (conversationId: string, message: Message) => void;
  applyUnpinMessage: (conversationId: string, messageId: string) => void;
}

function sortConversations(items: ConversationListItem[]): ConversationListItem[] {
  return [...items].sort((a, b) => {
    const aSaved = a.type === "saved" ? 0 : 1;
    const bSaved = b.type === "saved" ? 0 : 1;
    if (aSaved !== bSaved) return aSaved - bSaved;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

function findMessageIndex(messages: Message[], msg: Message): number {
  const byId = messages.findIndex((m) => m.id === msg.id);
  if (byId >= 0) return byId;
  if (msg.client_msg_id) {
    return messages.findIndex((m) => m.client_msg_id === msg.client_msg_id || m.id === msg.client_msg_id);
  }
  return -1;
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  activeConversation: null,
  messages: {},
  onlineUsers: new Set(),
  typingUsers: {},
  readReceipts: {},
  wsStatus: "disconnected",
  loading: false,
  error: null,
  showNewChat: false,
  showNewGroup: false,
  showGroupSettings: false,
  showArchived: false,
  pinnedMessages: {},

  setWsStatus: (status) => set({ wsStatus: status }),

  setShowNewChat: (show) => set({ showNewChat: show }),
  setShowNewGroup: (show) => set({ showNewGroup: show }),
  setShowGroupSettings: (show) => set({ showGroupSettings: show }),
  setShowArchived: (show) => set({ showArchived: show }),
  setActiveConversation: (id) => set({ activeConversationId: id }),

  fetchConversations: async (includeArchived) => {
    set({ loading: true });
    try {
      const archived = includeArchived ?? get().showArchived;
      const conversations = sortConversations(await api.getConversations(archived));
      set({ conversations, loading: false, error: null });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Не удалось загрузить чаты",
      });
    }
  },

  selectConversation: async (id, sendWs) => {
    set({ activeConversationId: id, loading: true });
    try {
      const messages = await api.getMessages(id);
      const detail = await api.getConversation(id);
      let pins: Message[] = [];
      try {
        pins = await api.getPinnedMessages(id);
      } catch {
        pins = [];
      }
      set((state) => ({
        messages: { ...state.messages, [id]: messages },
        activeConversation: detail,
        pinnedMessages: { ...state.pinnedMessages, [id]: pins },
        loading: false,
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, unread_count: 0 } : c,
        ),
      }));

      if (messages.length > 0 && sendWs) {
        const lastSeq = messages[messages.length - 1].seq;
        get().markAsRead(id, lastSeq, sendWs);
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Не удалось открыть чат",
      });
    }
  },

  startDirectChat: async (userId, sendWs) => {
    const conv = await api.createDirectChat(userId);
    await get().fetchConversations();
    set({ showNewChat: false });
    await get().selectConversation(conv.id, sendWs);
  },

  startGroupChat: async (name, memberIds, sendWs) => {
    const conv = await api.createGroupChat(name, memberIds);
    await get().fetchConversations();
    set({ showNewGroup: false });
    await get().selectConversation(conv.id, sendWs);
  },

  addGroupMember: async (userId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    const detail = await api.addMember(convId, userId);
    set({ activeConversation: detail });
  },

  removeGroupMember: async (userId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    const result = await api.removeMember(convId, userId);
    if ("message" in result) return;
    set({ activeConversation: result });
  },

  leaveGroup: async (userId) => {
    const convId = get().activeConversationId;
    if (!convId) return;
    await api.removeMember(convId, userId);
    set({
      activeConversationId: null,
      activeConversation: null,
      showGroupSettings: false,
    });
    await get().fetchConversations();
  },

  addMessage: (message) => {
    const convId = message.conversation_id;
    const activeId = get().activeConversationId;

    set((state) => {
      const existing = state.messages[convId] || [];
      const idx = findMessageIndex(existing, message);
      let updated: Message[];

      if (idx >= 0) {
        updated = [...existing];
        updated[idx] = { ...message, status: "sent" };
      } else {
        updated = [...existing, { ...message, status: message.status ?? "sent" }];
      }

      const isActive = convId === activeId;
      const conversations = state.conversations.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          last_message: message,
          updated_at: message.created_at,
          unread_count: isActive ? 0 : c.unread_count + 1,
        };
      });
      conversations.sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      );

      return {
        messages: { ...state.messages, [convId]: updated },
        conversations: sortConversations(conversations),
      };
    });
  },

  syncMessages: (conversationId, newMessages) => {
    set((state) => {
      const existing = state.messages[conversationId] || [];
      const merged = [...existing];
      for (const m of newMessages) {
        const idx = findMessageIndex(merged, m);
        if (idx >= 0) merged[idx] = { ...m, status: "sent" };
        else merged.push({ ...m, status: "sent" });
      }
      merged.sort((a, b) => a.seq - b.seq);
      return { messages: { ...state.messages, [conversationId]: merged } };
    });
    newMessages.forEach((m) => get().updateConversationPreview(m));
  },

  updateConversationPreview: (message) => {
    set((state) => {
      const updated = state.conversations.map((c) => {
        if (c.id !== message.conversation_id) return c;
        return { ...c, last_message: message, updated_at: message.created_at };
      });
      updated.sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      );
      return { conversations: sortConversations(updated) };
    });
  },

  sendMessage: (content, sendWs, user) => {
    const convId = get().activeConversationId;
    if (!convId || !content.trim()) return "";

    const clientMsgId = crypto.randomUUID();
    const optimistic: Message = {
      id: clientMsgId,
      conversation_id: convId,
      sender_id: user.id,
      sender: user,
      content: content.trim(),
      content_type: "text",
      file_url: null,
      seq: -1,
      client_msg_id: clientMsgId,
      created_at: new Date().toISOString(),
      status: "pending",
    };
    get().addMessage(optimistic);

    sendWs({
      type: "send_message",
      conversation_id: convId,
      content: content.trim(),
      content_type: "text",
      client_msg_id: clientMsgId,
    });
    return clientMsgId;
  },

  sendGifMessage: (url, title, sendWs, user) => {
    const convId = get().activeConversationId;
    if (!convId || !url) return "";

    const clientMsgId = crypto.randomUUID();
    const optimistic: Message = {
      id: clientMsgId,
      conversation_id: convId,
      sender_id: user.id,
      sender: user,
      content: title,
      content_type: "gif",
      file_url: url,
      seq: -1,
      client_msg_id: clientMsgId,
      created_at: new Date().toISOString(),
      status: "pending",
    };
    get().addMessage(optimistic);

    sendWs({
      type: "send_message",
      conversation_id: convId,
      content: title,
      content_type: "gif",
      file_url: url,
      client_msg_id: clientMsgId,
    });
    return clientMsgId;
  },

  sendFileMessage: async (file, sendWs, user) => {
    const convId = get().activeConversationId;
    if (!convId) return "";

    const clientMsgId = crypto.randomUUID();
    const optimistic: Message = {
      id: clientMsgId,
      conversation_id: convId,
      sender_id: user.id,
      sender: user,
      content: file.name,
      content_type: "file",
      file_url: null,
      seq: -1,
      client_msg_id: clientMsgId,
      created_at: new Date().toISOString(),
      status: "pending",
    };
    get().addMessage(optimistic);

    try {
      const uploaded = await api.uploadFile(file);
      set((state) => {
        const msgs = state.messages[convId] || [];
        const idx = msgs.findIndex((m) => m.client_msg_id === clientMsgId);
        if (idx < 0) return state;
        const updated = [...msgs];
        updated[idx] = {
          ...updated[idx],
          content: uploaded.filename,
          content_type: uploaded.content_type,
          file_url: uploaded.url,
        };
        return { messages: { ...state.messages, [convId]: updated } };
      });

      sendWs({
        type: "send_message",
        conversation_id: convId,
        content: uploaded.filename,
        content_type: uploaded.content_type,
        file_url: uploaded.url,
        client_msg_id: clientMsgId,
      });
      return clientMsgId;
    } catch {
      get().failMessage(clientMsgId);
      return clientMsgId;
    }
  },

  confirmMessage: (clientMsgId, messageId, seq) => {
    set((state) => {
      const next = { ...state.messages };
      for (const convId of Object.keys(next)) {
        const msgs = next[convId];
        const idx = msgs.findIndex(
          (m) => m.client_msg_id === clientMsgId || m.id === clientMsgId,
        );
        if (idx >= 0) {
          const updated = [...msgs];
          updated[idx] = {
            ...updated[idx],
            id: messageId,
            seq,
            status: "sent",
          };
          next[convId] = updated;
        }
      }
      return { messages: next };
    });
  },

  failMessage: (clientMsgId) => {
    set((state) => {
      const next = { ...state.messages };
      for (const convId of Object.keys(next)) {
        const msgs = next[convId];
        const idx = msgs.findIndex(
          (m) => m.client_msg_id === clientMsgId || m.id === clientMsgId,
        );
        if (idx >= 0) {
          const updated = [...msgs];
          updated[idx] = { ...updated[idx], status: "failed" };
          next[convId] = updated;
        }
      }
      return { messages: next };
    });
  },

  markAsRead: (conversationId, seq, sendWs) => {
    sendWs({ type: "mark_read", conversation_id: conversationId, seq });
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId ? { ...c, unread_count: 0 } : c,
      ),
    }));
  },

  setUserOnline: (userId, online) => {
    set((state) => {
      const next = new Set(state.onlineUsers);
      if (online) next.add(userId);
      else next.delete(userId);
      return { onlineUsers: next };
    });
  },

  setPresenceSnapshot: (userIds) => {
    set({ onlineUsers: new Set(userIds) });
  },

  setTyping: (conversationId, userId, isTyping) => {
    set((state) => {
      const convTyping = new Set(state.typingUsers[conversationId] || []);
      if (isTyping) convTyping.add(userId);
      else convTyping.delete(userId);
      return {
        typingUsers: { ...state.typingUsers, [conversationId]: convTyping },
      };
    });
  },

  setReadReceipt: (conversationId, userId, seq) => {
    set((state) => ({
      readReceipts: {
        ...state.readReceipts,
        [conversationId]: {
          ...(state.readReceipts[conversationId] || {}),
          [userId]: seq,
        },
      },
    }));
  },

  onWsReconnect: (sendWs) => {
    const { conversations, activeConversationId, messages } = get();
    if (conversations.length > 0) {
      sendWs({
        type: "subscribe",
        conversation_ids: conversations.map((c) => c.id),
      });
    }
    if (activeConversationId) {
      const msgs = messages[activeConversationId] || [];
      const sinceSeq = msgs.length > 0 ? msgs[msgs.length - 1].seq : 0;
      if (sinceSeq > 0) {
        sendWs({
          type: "sync",
          conversation_id: activeConversationId,
          since_seq: sinceSeq,
        });
      }
    }
    get().fetchConversations();
  },

  notifyTyping: (sendWs) => {
    const convId = get().activeConversationId;
    if (convId) sendWs({ type: "typing_start", conversation_id: convId });
  },

  stopTyping: (sendWs) => {
    const convId = get().activeConversationId;
    if (convId) sendWs({ type: "typing_stop", conversation_id: convId });
  },

  editMessage: async (messageId, content) => {
    const updated = await api.editMessage(messageId, content);
    get().applyMessageUpdate(updated);
  },

  deleteMessage: async (messageId) => {
    const result = await api.deleteMessage(messageId);
    get().removeMessageFromList(result.conversation_id, result.message_id);
  },

  applyMessageUpdate: (message) => {
    set((state) => {
      const convId = message.conversation_id;
      const existing = state.messages[convId] || [];
      const idx = existing.findIndex((m) => m.id === message.id);
      if (idx < 0) return state;

      const updatedMsgs = [...existing];
      updatedMsgs[idx] = { ...message, status: "sent" };

      const conversations = state.conversations.map((c) => {
        if (c.id !== convId) return c;
        if (c.last_message?.id === message.id) {
          return { ...c, last_message: message };
        }
        return c;
      });

      return {
        messages: { ...state.messages, [convId]: updatedMsgs },
        conversations,
      };
    });
  },

  removeMessageFromList: (conversationId, messageId) => {
    set((state) => {
      const existing = state.messages[conversationId] || [];
      const filtered = existing.filter((m) => m.id !== messageId);

      const conversations = state.conversations.map((c) => {
        if (c.id !== conversationId) return c;
        if (c.last_message?.id === messageId) {
          const last = filtered.length > 0 ? filtered[filtered.length - 1] : null;
          return { ...c, last_message: last };
        }
        return c;
      });

      return {
        messages: { ...state.messages, [conversationId]: filtered },
        conversations,
      };
    });
  },

  forwardMessage: async (messageId, conversationIds) => {
    const forwarded = await api.forwardMessage(messageId, conversationIds);
    for (const msg of forwarded) {
      get().addMessage(msg);
    }
    await get().fetchConversations();
    return forwarded;
  },

  pinMessage: async (conversationId, messageId) => {
    const pinned = await api.pinMessage(conversationId, messageId);
    set((state) => {
      const existing = state.pinnedMessages[conversationId] || [];
      if (existing.some((m) => m.id === pinned.id)) return state;
      return {
        pinnedMessages: {
          ...state.pinnedMessages,
          [conversationId]: [pinned, ...existing],
        },
      };
    });
  },

  unpinMessage: async (conversationId, messageId) => {
    await api.unpinMessage(conversationId, messageId);
    set((state) => ({
      pinnedMessages: {
        ...state.pinnedMessages,
        [conversationId]: (state.pinnedMessages[conversationId] || []).filter(
          (m) => m.id !== messageId,
        ),
      },
    }));
  },

  fetchPinnedMessages: async (conversationId) => {
    const pins = await api.getPinnedMessages(conversationId);
    set((state) => ({
      pinnedMessages: { ...state.pinnedMessages, [conversationId]: pins },
    }));
  },

  archiveConversation: async (conversationId) => {
    await api.archiveConversation(conversationId);
    const activeId = get().activeConversationId;
    if (activeId === conversationId) {
      set({ activeConversationId: null, activeConversation: null });
    }
    await get().fetchConversations();
  },

  unarchiveConversation: async (conversationId) => {
    await api.unarchiveConversation(conversationId);
    await get().fetchConversations();
  },

  applyPinMessage: (conversationId, message) => {
    set((state) => {
      const existing = state.pinnedMessages[conversationId] || [];
      if (existing.some((m) => m.id === message.id)) return state;
      return {
        pinnedMessages: {
          ...state.pinnedMessages,
          [conversationId]: [message, ...existing],
        },
      };
    });
  },

  applyUnpinMessage: (conversationId, messageId) => {
    set((state) => ({
      pinnedMessages: {
        ...state.pinnedMessages,
        [conversationId]: (state.pinnedMessages[conversationId] || []).filter(
          (m) => m.id !== messageId,
        ),
      },
    }));
  },
}));
