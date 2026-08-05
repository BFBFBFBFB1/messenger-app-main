import { useState } from "react";
import { Button, Input, Label, Spinner, TextField } from "@heroui/react";
import { api } from "../api/client";
import type { ConversationDetail } from "../types/chat";
import type { User } from "../types/user";
import { HeroModal } from "./ui/HeroModal";

interface GroupSettingsModalProps {
  conversation: ConversationDetail;
  currentUserId: string;
  onClose: () => void;
  onAddMember: (userId: string) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onLeave: () => Promise<void>;
}

export function GroupSettingsModal({
  conversation,
  currentUserId,
  onClose,
  onAddMember,
  onRemoveMember,
  onLeave,
}: GroupSettingsModalProps) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);

  const memberIds = new Set(conversation.members.map((m) => m.id));

  const handleSearch = async (q: string) => {
    setQuery(q);
    if (q.length < 1) {
      setUsers([]);
      return;
    }
    setSearching(true);
    try {
      const results = await api.searchUsers(q);
      setUsers(results.filter((u) => !memberIds.has(u.id)));
    } catch {
      setUsers([]);
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async (userId: string) => {
    setLoading(true);
    try {
      await onAddMember(userId);
      setQuery("");
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setLoading(true);
    try {
      await onRemoveMember(userId);
    } finally {
      setLoading(false);
    }
  };

  return (
    <HeroModal
      open
      onClose={onClose}
      title={conversation.name ?? "Группа"}
      footer={
        <Button
          variant="danger-soft"
          fullWidth
          isDisabled={loading}
          onPress={onLeave}
        >
          Покинуть группу
        </Button>
      }
    >
      <p className="mb-2 text-sm text-slate-400">
        Участники ({conversation.members.length})
      </p>
      <div className="mb-4 max-h-40 space-y-1 overflow-y-auto">
        {conversation.members.map((member) => (
          <div
            key={member.id}
            className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-slate-800/50"
          >
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-medium">
                {member.display_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-sm">{member.display_name}</p>
                <p className="text-xs text-slate-400">@{member.username}</p>
              </div>
            </div>
            {member.id !== currentUserId && (
              <Button
                size="sm"
                variant="ghost"
                isDisabled={loading}
                onPress={() => handleRemove(member.id)}
                className="text-red-400"
              >
                Удалить
              </Button>
            )}
          </div>
        ))}
      </div>

      <TextField fullWidth>
        <Label>Добавить участника</Label>
        <Input
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Поиск пользователя..."
        />
      </TextField>

      <div className="mt-2 max-h-32 overflow-y-auto">
        {searching && (
          <div className="flex justify-center py-2">
            <Spinner size="sm" />
          </div>
        )}
        {users.map((user) => (
          <button
            key={user.id}
            type="button"
            onClick={() => handleAdd(user.id)}
            disabled={loading}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-800/80 disabled:opacity-50"
          >
            <p className="text-sm">{user.display_name}</p>
            <span className="text-xs text-indigo-400">+ добавить</span>
          </button>
        ))}
      </div>
    </HeroModal>
  );
}
