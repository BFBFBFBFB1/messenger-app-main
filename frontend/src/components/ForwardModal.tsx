import { useEffect, useState } from "react";
import { Button, Checkbox, Spinner } from "@heroui/react";
import { api } from "../api/client";
import type { ConversationListItem } from "../types/chat";
import { messagePreview, conversationTitle } from "../types/chat";
import { UserAvatar } from "./UserAvatar";
import { FormAlert } from "./ui/FormAlert";
import { HeroModal } from "./ui/HeroModal";

interface ForwardModalProps {
  currentConversationId?: string | null;
  onClose: () => void;
  onForward: (conversationIds: string[]) => Promise<void>;
}

export function ForwardModal({
  currentConversationId,
  onClose,
  onForward,
}: ForwardModalProps) {
  const [targets, setTargets] = useState<ConversationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api.getConversations(false);
        if (!cancelled) {
          setTargets(
            list.filter((c) => !c.is_archived && c.id !== currentConversationId),
          );
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Не удалось загрузить чаты";
          setError(
            msg === "Not Found"
              ? "Сервер не обновлён. Перезапустите backend из папки backend/"
              : msg,
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentConversationId]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async () => {
    if (selected.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onForward([...selected]);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Не удалось переслать";
      setError(
        msg === "Not Found"
          ? "Пересылка недоступна — перезапустите backend: .\\scripts\\run-backend.ps1"
          : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <HeroModal
      open
      onClose={onClose}
      title="Переслать сообщение"
      footer={
        <Button
          variant="primary"
          fullWidth
          isDisabled={busy || selected.size === 0}
          onPress={handleSubmit}
        >
          {busy ? "Отправка…" : `Переслать (${selected.size})`}
        </Button>
      }
    >
      {error && <FormAlert status="danger" message={error} />}

      <div className="max-h-64 space-y-1 overflow-y-auto">
        {loading && (
          <div className="flex justify-center py-6">
            <Spinner size="sm" />
          </div>
        )}
        {!loading && targets.length === 0 && (
          <p className="text-sm text-slate-500">Нет доступных чатов</p>
        )}
        {targets.map((conv) => {
          const checked = selected.has(conv.id);
          return (
            <button
              key={conv.id}
              type="button"
              onClick={() => toggle(conv.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-800/80 ${
                checked ? "bg-slate-800 ring-1 ring-indigo-500/60" : ""
              }`}
            >
              <Checkbox isSelected={checked} aria-label="Выбрать чат" />
              {conv.type === "saved" ? (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-600/30 text-sm">
                  ⭐
                </div>
              ) : conv.type === "group" ? (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm">
                  👥
                </div>
              ) : (
                <UserAvatar
                  user={conv.other_user}
                  name={conversationTitle(conv)}
                  avatarUrl={conv.avatar_url}
                  size="md"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{conversationTitle(conv)}</p>
                <p className="truncate text-xs text-slate-400">
                  {messagePreview(conv.last_message)}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </HeroModal>
  );
}
