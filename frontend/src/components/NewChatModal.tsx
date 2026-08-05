import { useState } from "react";
import { Input, Label, Spinner, TextField } from "@heroui/react";
import { api } from "../api/client";
import type { User } from "../types/user";
import { HeroModal } from "./ui/HeroModal";

interface NewChatModalProps {
  onClose: () => void;
  onSelect: (userId: string) => void;
}

export function NewChatModal({ onClose, onSelect }: NewChatModalProps) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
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

  return (
    <HeroModal open onClose={onClose} title="Новый чат">
      <TextField fullWidth className="mb-4">
        <Label>Поиск</Label>
        <Input
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Поиск по username или имени..."
          autoFocus
        />
      </TextField>

      <div className="max-h-64 overflow-y-auto">
        {searching && (
          <div className="flex justify-center py-4">
            <Spinner size="sm" />
          </div>
        )}
        {!searching && users.length === 0 && query && (
          <p className="text-sm text-slate-500">Никого не найдено</p>
        )}
        {users.map((user) => (
          <button
            key={user.id}
            type="button"
            onClick={() => onSelect(user.id)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-800/80"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-medium">
              {user.display_name.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-medium">{user.display_name}</p>
              <p className="text-xs text-slate-400">@{user.username}</p>
            </div>
          </button>
        ))}
      </div>
    </HeroModal>
  );
}
