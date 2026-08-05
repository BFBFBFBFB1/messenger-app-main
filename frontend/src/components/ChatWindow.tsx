import { FormEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { Button, Input, Label, TextArea, TextField } from "@heroui/react";
import type { Message } from "../types/chat";
import { EmojiGifPicker } from "./EmojiGifPicker";
import { FormAlert } from "./ui/FormAlert";

interface MessageListProps {
  messages: Message[];
  currentUserId: string;
  otherUserReadSeq?: number;
  pinnedIds?: Set<string>;
  onEdit: (messageId: string, content: string) => Promise<void>;
  onDelete: (messageId: string) => Promise<void>;
  onForward?: (message: Message) => void;
  onPin?: (messageId: string) => Promise<void>;
  onUnpin?: (messageId: string) => Promise<void>;
}

function CallMessageContent({ content }: { content: string | null }) {
  if (!content) return <p className="text-sm opacity-90">Звонок</p>;
  try {
    const meta = JSON.parse(content) as {
      status?: string;
      call_type?: string;
      duration?: number;
    };
    const isVideo = meta.call_type === "video";
    const icon = isVideo ? "📹" : "📞";
    let label = "Звонок";
    if (meta.status === "ended" && meta.duration) {
      const m = Math.floor(meta.duration / 60);
      const s = meta.duration % 60;
      label = `Звонок · ${m}:${s.toString().padStart(2, "0")}`;
    } else if (meta.status === "missed") {
      label = isVideo ? "Пропущенный видеозвонок" : "Пропущенный звонок";
    } else if (meta.status === "rejected") {
      label = "Отклонённый звонок";
    } else if (meta.status === "busy") {
      label = "Абонент занят";
    }
    return (
      <p className="flex items-center gap-2 text-sm">
        <span>{icon}</span>
        <span>{label}</span>
      </p>
    );
  } catch {
    return <p className="text-sm">📞 Звонок</p>;
  }
}

function MessageContent({ msg }: { msg: Message }) {
  if (msg.content_type === "call") {
    return <CallMessageContent content={msg.content} />;
  }

  if ((msg.content_type === "image" || msg.content_type === "gif") && msg.file_url) {
    return (
      <a href={msg.file_url} target="_blank" rel="noopener noreferrer">
        <img
          src={msg.file_url}
          alt={msg.content || (msg.content_type === "gif" ? "GIF" : "Изображение")}
          className="max-h-64 rounded-lg object-contain"
        />
      </a>
    );
  }

  if (msg.content_type === "file" && msg.file_url) {
    return (
      <a
        href={msg.file_url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 underline hover:opacity-80"
      >
        <span>📎</span>
        <span>{msg.content || "Файл"}</span>
      </a>
    );
  }

  return (
    <>
      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
    </>
  );
}

export function MessageList({
  messages,
  currentUserId,
  otherUserReadSeq,
  pinnedIds,
  onEdit,
  onDelete,
  onForward,
  onPin,
  onUnpin,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, editingId]);

  useEffect(() => {
    if (!menuId) return;
    const close = () => setMenuId(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuId]);

  const startEdit = (msg: Message) => {
    setMenuId(null);
    setEditingId(msg.id);
    setEditText(msg.content || "");
    setActionError(null);
  };

  const handleContextMenu = (e: MouseEvent, msg: Message) => {
    const isPending = msg.status === "pending";
    const isFailed = msg.status === "failed";
    if (isPending || isFailed) return;
    e.preventDefault();
    setMenuId(msg.id);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setActionError(null);
  };

  const submitEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingId || !editText.trim()) return;
    setBusyId(editingId);
    setActionError(null);
    try {
      await onEdit(editingId, editText.trim());
      cancelEdit();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Не удалось изменить");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (messageId: string) => {
    if (!confirm("Удалить сообщение?")) return;
    setBusyId(messageId);
    setActionError(null);
    try {
      await onDelete(messageId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Не удалось удалить");
    } finally {
      setBusyId(null);
    }
  };

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
        Нет сообщений. Напишите первым!
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-4">
      {actionError && <FormAlert status="danger" message={actionError} />}
      {messages.map((msg) => {
        const isOwn = msg.sender_id === currentUserId;
        const isRead =
          isOwn && otherUserReadSeq !== undefined && msg.seq > 0 && msg.seq <= otherUserReadSeq;
        const isPending = msg.status === "pending";
        const isFailed = msg.status === "failed";
        const isEditing = editingId === msg.id;
        const isBusy = busyId === msg.id;
        const canEdit = isOwn && msg.content_type === "text" && !isPending && !isFailed;
        const canForward =
          !isPending && !isFailed && msg.content_type !== "call" && !msg.deleted_at;
        const canPin =
          !isPending && !isFailed && msg.content_type !== "call" && !msg.deleted_at;
        const isPinned = pinnedIds?.has(msg.id);
        const showMenu = !isEditing && !isPending && !isFailed;

        return (
          <div key={msg.id} className={`group flex ${isOwn ? "justify-end" : "justify-start"}`}>
            <div
              className={`relative max-w-[70%] rounded-2xl px-4 py-2 text-sm ${
                isOwn
                  ? isFailed
                    ? "bg-red-900/50 text-red-200"
                    : "bg-indigo-600 text-white"
                  : "border border-slate-700 bg-slate-800 text-slate-100"
              } ${isPending ? "opacity-70" : ""}`}
              onContextMenu={(e) => handleContextMenu(e, msg)}
            >
              {showMenu && (
                <div className="absolute -top-1 right-1">
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    onPress={() => setMenuId(menuId === msg.id ? null : msg.id)}
                    className="opacity-0 transition-opacity group-hover:opacity-100"
                    aria-label="Действия"
                  >
                    ⋮
                  </Button>
                  {menuId === msg.id && (
                    <div
                      className="absolute right-0 top-full z-10 mt-1 min-w-[140px] rounded-xl border border-slate-600 bg-slate-900 py-1 shadow-lg"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canForward && onForward && (
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          isDisabled={isBusy}
                          onPress={() => {
                            setMenuId(null);
                            onForward(msg);
                          }}
                          className="justify-start text-xs"
                        >
                          Переслать
                        </Button>
                      )}
                      {canPin && isPinned && onUnpin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          isDisabled={isBusy}
                          onPress={async () => {
                            setMenuId(null);
                            setBusyId(msg.id);
                            try {
                              await onUnpin(msg.id);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="justify-start text-xs"
                        >
                          Открепить
                        </Button>
                      )}
                      {canPin && !isPinned && onPin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          isDisabled={isBusy}
                          onPress={async () => {
                            setMenuId(null);
                            setBusyId(msg.id);
                            try {
                              await onPin(msg.id);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="justify-start text-xs"
                        >
                          Закрепить
                        </Button>
                      )}
                      {isOwn && canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          isDisabled={isBusy}
                          onPress={() => startEdit(msg)}
                          className="justify-start text-xs"
                        >
                          Редактировать
                        </Button>
                      )}
                      {isOwn && (
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          isDisabled={isBusy}
                          onPress={() => {
                            setMenuId(null);
                            handleDelete(msg.id);
                          }}
                          className="justify-start text-xs text-red-400"
                        >
                          Удалить
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
              {!isOwn && msg.sender && (
                <p className="mb-1 text-xs font-medium text-indigo-300">
                  {msg.sender.display_name}
                </p>
              )}

              {isEditing ? (
                <form onSubmit={submitEdit} className="space-y-2">
                  <TextArea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    rows={2}
                    isDisabled={isBusy}
                    fullWidth
                  />
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      isDisabled={isBusy || !editText.trim()}
                    >
                      Сохранить
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      isDisabled={isBusy}
                      onPress={cancelEdit}
                    >
                      Отмена
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  {msg.forwarded_from?.sender_name && !isEditing && (
                    <p className="mb-1 text-[10px] opacity-75">
                      ↪ от {msg.forwarded_from.sender_name}
                    </p>
                  )}
                  <MessageContent msg={msg} />
                </>
              )}

              <div
                className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                  isOwn ? "text-indigo-200" : "text-slate-500"
                }`}
              >
                {msg.edited_at && !isEditing && (
                  <span className="opacity-75">изменено</span>
                )}
                <span>
                  {new Date(msg.created_at).toLocaleTimeString("ru-RU", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                {isOwn && isFailed && <span title="Не отправлено">✕</span>}
                {isOwn && isPending && <span title="Отправка…">…</span>}
                {isOwn && !isPending && !isFailed && (
                  <span title={isRead ? "Прочитано" : "Доставлено"}>
                    {isRead ? "✓✓" : "✓"}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}

interface MessageInputProps {
  onSend: (content: string) => void;
  onFileSelect: (file: File) => void;
  onGifSelect: (url: string, title: string) => void;
  onTyping?: () => void;
  onStopTyping?: () => void;
  disabled?: boolean;
}

export function MessageInput({
  onSend,
  onFileSelect,
  onGifSelect,
  onTyping,
  onStopTyping,
  disabled,
}: MessageInputProps) {
  const [text, setText] = useState("");
  const [showPicker, setShowPicker] = useState(false);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (value: string) => {
    setText(value);
    onTyping?.();
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => onStopTyping?.(), 2000);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onStopTyping?.();
    onSend(text);
    setText("");
    setShowPicker(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onFileSelect(file);
    e.target.value = "";
  };

  const handleEmoji = (emoji: string) => {
    setText((prev) => prev + emoji);
    setShowPicker(false);
  };

  const handleGif = (url: string, title: string) => {
    onGifSelect(url, title);
    setShowPicker(false);
  };

  return (
    <form onSubmit={handleSubmit} className="relative border-t border-slate-800 p-4">
      {showPicker && (
        <EmojiGifPicker
          onEmoji={handleEmoji}
          onGif={handleGif}
          onClose={() => setShowPicker(false)}
        />
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          isIconOnly
          isDisabled={disabled}
          onPress={() => setShowPicker((v) => !v)}
          aria-label="Эмодзи и GIF"
        >
          😊
        </Button>
        <Button
          type="button"
          variant="outline"
          isIconOnly
          isDisabled={disabled}
          onPress={() => fileInputRef.current?.click()}
          aria-label="Отправить файл"
        >
          📎
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.doc,.docx,.txt"
          onChange={handleFileChange}
        />
        <TextField fullWidth className="flex-1">
          <Label className="sr-only">Сообщение</Label>
          <Input
            type="text"
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => onStopTyping?.()}
            placeholder="Сообщение..."
            isDisabled={disabled}
          />
        </TextField>
        <Button
          type="submit"
          variant="primary"
          isDisabled={disabled || !text.trim()}
        >
          →
        </Button>
      </div>
    </form>
  );
}
