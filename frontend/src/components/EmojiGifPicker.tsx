import { useEffect, useState } from "react";
import { Button, Input, Label, Spinner, TextField } from "@heroui/react";
import { api } from "../api/client";

const EMOJIS = [
  "😀", "😂", "😍", "🥰", "😊", "😎", "🤔", "😢", "😭", "😡",
  "👍", "👎", "👋", "🙏", "💪", "❤️", "🔥", "⭐", "🎉", "✅",
  "❌", "💯", "🙈", "🙉", "🙊", "😴", "🤯", "😱", "🥳", "🤝",
  "👀", "💀", "🫡", "🤡", "💩", "🍕", "🍺", "☕", "🚀", "💡",
];

interface GifItem {
  id: string;
  title: string;
  url: string;
  preview_url: string;
}

interface EmojiGifPickerProps {
  onEmoji: (emoji: string) => void;
  onGif: (url: string, title: string) => void;
  onClose: () => void;
}

export function EmojiGifPicker({ onEmoji, onGif, onClose }: EmojiGifPickerProps) {
  const [tab, setTab] = useState<"emoji" | "gif">("emoji");
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [gifConfigured, setGifConfigured] = useState(true);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (tab !== "gif" || query.length < 2) {
      setGifs([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await api.searchGifs(query);
        setGifConfigured(data.configured);
        setGifs(data.results);
      } catch {
        setGifs([]);
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [tab, query]);

  return (
    <div className="absolute bottom-full left-0 z-10 mb-2 w-72 rounded-xl border border-slate-700 bg-slate-900 shadow-xl">
      <div className="flex border-b border-slate-800">
        <Button
          variant={tab === "emoji" ? "secondary" : "ghost"}
          size="sm"
          fullWidth
          onPress={() => setTab("emoji")}
        >
          Эмодзи
        </Button>
        <Button
          variant={tab === "gif" ? "secondary" : "ghost"}
          size="sm"
          fullWidth
          onPress={() => setTab("gif")}
        >
          GIF
        </Button>
        <Button isIconOnly variant="ghost" size="sm" onPress={onClose} aria-label="Закрыть">
          ✕
        </Button>
      </div>

      {tab === "emoji" && (
        <div className="grid grid-cols-8 gap-1 p-3">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => onEmoji(emoji)}
              className="rounded p-1 text-lg hover:bg-slate-800"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {tab === "gif" && (
        <div className="p-3">
          <TextField fullWidth className="mb-2">
            <Label className="sr-only">Поиск GIF</Label>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск GIF…"
            />
          </TextField>
          {!gifConfigured && (
            <p className="mb-2 text-xs text-slate-500">
              Добавьте GIPHY_API_KEY в .env для поиска GIF. Загрузка GIF-файлов через 📎 работает.
            </p>
          )}
          {searching && (
            <div className="flex justify-center py-2">
              <Spinner size="sm" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto">
            {gifs.map((gif) => (
              <button
                key={gif.id}
                onClick={() => onGif(gif.url, gif.title)}
                className="overflow-hidden rounded-lg hover:ring-2 hover:ring-indigo-500"
              >
                <img src={gif.preview_url} alt={gif.title} className="h-20 w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
