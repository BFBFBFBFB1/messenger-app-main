import type { User } from "./user";

export type MessageStatus = "pending" | "sent" | "failed";

export interface ForwardedFrom {
  message_id?: string | null;
  conversation_id?: string | null;
  sender_name?: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender: User | null;
  content: string | null;
  content_type: string;
  file_url: string | null;
  seq: number;
  client_msg_id: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  forwarded_from?: ForwardedFrom | null;
  created_at: string;
  /** Локальный статус для optimistic UI (не с сервера) */
  status?: MessageStatus;
}

export interface ConversationListItem {
  id: string;
  type: string;
  title: string;
  avatar_url: string | null;
  other_user: User | null;
  last_message: Message | null;
  unread_count: number;
  is_archived?: boolean;
  updated_at: string;
}

export interface ConversationDetail {
  id: string;
  type: string;
  name: string | null;
  avatar_url: string | null;
  created_at: string;
  members: User[];
  last_message: Message | null;
  unread_count: number;
}

export interface UploadResult {
  url: string;
  mime: string;
  size: number;
  content_type: string;
  filename: string;
}

export interface WSEvent {
  type: string;
  message?: Message;
  messages?: Message[];
  message_id?: string;
  client_msg_id?: string;
  seq?: number;
  conversation_ids?: string[];
  conversation_id?: string;
  user_id?: string;
  status?: string;
  is_typing?: boolean;
  online_user_ids?: string[];
  call_id?: string;
  call_type?: string;
  caller_id?: string;
  caller_name?: string;
  callee_id?: string;
  sdp?: string;
  candidate?: string;
  sdpMid?: string;
  sdpMLineIndex?: number;
  reason?: string;
  duration_sec?: number;
}

export type WSConnectionStatus = "connecting" | "connected" | "disconnected";

export function messagePreview(msg: Message | null): string {
  if (!msg) return "Нет сообщений";
  if (msg.deleted_at) return "Сообщение удалено";
  if (msg.content_type === "call") return formatCallPreview(msg.content);
  if (msg.content_type === "gif") return "GIF";
  if (msg.content_type === "image") return "📷 Фото";
  if (msg.content_type === "file") return `📎 ${msg.content || "Файл"}`;
  const text = msg.content || "";
  if (msg.forwarded_from?.sender_name) {
    return `↪ ${text.slice(0, 40)}`;
  }
  return text;
}

function formatCallPreview(content: string | null): string {
  if (!content) return "Звонок";
  try {
    const meta = JSON.parse(content) as {
      status?: string;
      call_type?: string;
      duration?: number;
    };
    const typeLabel = meta.call_type === "video" ? "видеозвонок" : "звонок";
    if (meta.status === "ended" && meta.duration) {
      const m = Math.floor(meta.duration / 60);
      const s = meta.duration % 60;
      return `Звонок · ${m}:${s.toString().padStart(2, "0")}`;
    }
    if (meta.status === "missed") return `Пропущенный ${typeLabel}`;
    if (meta.status === "rejected") return "Отклонённый звонок";
    if (meta.status === "busy") return "Абонент занят";
    return "Звонок";
  } catch {
    return "Звонок";
  }
}

export function conversationTitle(conv: ConversationListItem): string {
  if (conv.type === "saved") return "Избранное";
  return conv.title;
}

export interface GifSearchResult {
  id: string;
  title: string;
  url: string;
  preview_url: string;
}

export interface GifSearchResponse {
  configured: boolean;
  results: GifSearchResult[];
  message?: string;
}
