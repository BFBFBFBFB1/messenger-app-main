import type { Message } from "../types/chat";
import { messagePreview } from "../types/chat";
import { soundService } from "./soundService";

export interface NotificationPrefs {
  soundEnabled: boolean;
  toastEnabled: boolean;
  desktopEnabled: boolean;
}

export function shouldNotifyMessage(
  message: Message,
  currentUserId: string,
  activeConversationId: string | null,
): boolean {
  if (message.sender_id === currentUserId) return false;
  if (message.conversation_id === activeConversationId && !document.hidden) return false;
  return true;
}

export async function requestDesktopPermission(): Promise<boolean> {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const result = await Notification.requestPermission();
  return result === "granted";
}

export function showDesktopNotification(
  title: string,
  body: string,
  icon?: string | null,
  onClick?: () => void,
) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const n = new Notification(title, {
    body,
    icon: icon || undefined,
    tag: "messenger-msg",
  });
  if (onClick) {
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
  }
}

export function notifyNewMessage(
  message: Message,
  prefs: NotificationPrefs,
  onToast: (payload: {
    id: string;
    conversationId: string;
    senderName: string;
    avatarUrl: string | null;
    preview: string;
  }) => void,
  onOpenChat?: (conversationId: string) => void,
) {
  const senderName = message.sender?.display_name ?? "Новое сообщение";
  const preview = messagePreview(message);

  if (prefs.soundEnabled) {
    soundService.playMessageSound();
  }

  if (prefs.toastEnabled) {
    onToast({
      id: message.id,
      conversationId: message.conversation_id,
      senderName,
      avatarUrl: message.sender?.avatar_url ?? null,
      preview,
    });
  }

  if (prefs.desktopEnabled && document.hidden) {
    showDesktopNotification(senderName, preview, message.sender?.avatar_url, () =>
      onOpenChat?.(message.conversation_id),
    );
  }
}
