import { Button } from "@heroui/react";
import type { Message } from "../types/chat";
import { messagePreview } from "../types/chat";

interface PinnedMessagesBarProps {
  pins: Message[];
  onUnpin: (messageId: string) => void;
  onScrollTo?: (messageId: string) => void;
}

export function PinnedMessagesBar({ pins, onUnpin, onScrollTo }: PinnedMessagesBarProps) {
  if (pins.length === 0) return null;

  return (
    <div className="border-b border-slate-800 bg-slate-900/80 px-4 py-2">
      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-slate-500">
        Закреплено
      </p>
      <div className="space-y-1">
        {pins.map((msg) => (
          <div
            key={msg.id}
            className="flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => onScrollTo?.(msg.id)}
              className="min-w-0 flex-1 truncate text-left text-slate-200 hover:text-indigo-300"
            >
              📌 {messagePreview(msg)}
            </button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={() => onUnpin(msg.id)}
              aria-label="Открепить"
              className="min-w-0 text-slate-500"
            >
              ✕
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
