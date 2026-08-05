import { useState } from "react";
import { Button, Input, Label, Spinner, TextField } from "@heroui/react";
import { api } from "../api/client";
import type { User } from "../types/user";
import { HeroModal } from "./ui/HeroModal";

interface NewGroupModalProps {
  onClose: () => void;
  onCreate: (name: string, memberIds: string[]) => void;
}

export function NewGroupModal({ onClose, onCreate }: NewGroupModalProps) {
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);

  const handleSearch = async (q: string) => {
    setQuery(q);
    if (q.length < 1) {
      setUsers([]);
      return;
    }
    setSearching(true);
    try {
      const results = await api.searchUsers(q);
      setUsers(results);
    } catch {
      setUsers([]);
    } finally {
      setSearching(false);
    }
  };

  const toggleUser = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = () => {
    if (!name.trim() || selected.size === 0) return;
    onCreate(name.trim(), [...selected]);
  };

  return (
    <HeroModal
      open
      onClose={onClose}
      title="Новая группа"
      footer={
        <Button
          variant="primary"
          fullWidth
          isDisabled={!name.trim() || selected.size === 0}
          onPress={handleCreate}
        >
          Создать группу
        </Button>
      }
    >
      <div className="space-y-3">
        <TextField fullWidth isRequired>
          <Label>Название группы</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Название группы"
          />
        </TextField>

        <TextField fullWidth>
          <Label>Участники</Label>
          <Input
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Добавить участников..."
          />
        </TextField>

        {selected.size > 0 && (
          <p className="text-xs text-slate-400">Выбрано: {selected.size}</p>
        )}

        <div className="max-h-48 overflow-y-auto">
          {searching && (
            <div className="flex justify-center py-4">
              <Spinner size="sm" />
            </div>
          )}
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => toggleUser(user.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-800/80 ${
                selected.has(user.id) ? "bg-indigo-900/40" : ""
              }`}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-medium">
                {user.display_name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{user.display_name}</p>
                <p className="text-xs text-slate-400">@{user.username}</p>
              </div>
              {selected.has(user.id) && <span className="text-indigo-400">✓</span>}
            </button>
          ))}
        </div>
      </div>
    </HeroModal>
  );
}
