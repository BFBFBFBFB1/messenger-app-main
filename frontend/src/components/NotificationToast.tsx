import { Card } from "@heroui/react";
import { UserAvatar } from "./UserAvatar";
import { useNotificationStore } from "../stores/notificationStore";

export function NotificationToastStack() {
  const toasts = useNotificationStore((s) => s.toasts);
  const removeToast = useNotificationStore((s) => s.removeToast);
  const onToastClick = useNotificationStore((s) => s.onToastClick);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[200] flex w-full max-w-sm flex-col gap-2">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          onClick={() => {
            onToastClick?.(toast.conversationId);
            removeToast(toast.id);
          }}
          className="pointer-events-auto w-full text-left transition-transform hover:scale-[1.02] animate-[slideIn_0.35s_ease-out]"
        >
          <Card className="flex items-center gap-3 p-3 shadow-2xl backdrop-blur-md">
            <Card.Content className="flex w-full items-center gap-3 p-0">
              <UserAvatar name={toast.senderName} avatarUrl={toast.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{toast.senderName}</p>
                <p className="truncate text-xs text-slate-400">{toast.preview}</p>
              </div>
            </Card.Content>
          </Card>
        </button>
      ))}
      <style>{`
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(24px); }
          to { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </div>
  );
}
