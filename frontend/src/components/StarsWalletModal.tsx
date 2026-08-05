import { useEffect, useState } from "react";
import { Button, Card, Spinner } from "@heroui/react";
import { api } from "../api/client";
import type { StarTransaction } from "../types/stars";
import { HeroModal } from "./ui/HeroModal";

function StarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17.8l-6.2 4.5 2.4-7.4L2 9.4h7.6L12 2z" />
    </svg>
  );
}

export function StarsWalletModal({
  balance,
  onClose,
  onBalanceChange,
}: {
  balance: number;
  onClose: () => void;
  onBalanceChange: (balance: number) => void;
}) {
  const [transactions, setTransactions] = useState<StarTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.getStarTransactions().then(setTransactions).finally(() => setLoading(false));
  }, []);

  const handleGrant = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.grantStars(100);
      onBalanceChange(res.balance);
      const txs = await api.getStarTransactions();
      setTransactions(txs);
      setMessage("+100 Stars (dev)");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async (pack: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.checkoutStars(pack);
      if (res.checkout_url) {
        window.location.href = res.checkout_url;
        return;
      }
      if (res.message) {
        setMessage(res.message);
        const bal = await api.getStarsBalance();
        onBalanceChange(bal.balance);
        const txs = await api.getStarTransactions();
        setTransactions(txs);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Ошибка оплаты");
    } finally {
      setBusy(false);
    }
  };

  return (
    <HeroModal
      open
      onClose={onClose}
      title="Кошелёк Stars"
      size="md"
    >
      <div className="py-4 text-center">
        <p className="flex items-center justify-center gap-2 text-4xl font-bold text-amber-400">
          <StarIcon className="h-8 w-8" />
          {balance}
        </p>
        <p className="mt-1 text-sm text-slate-400">Stars на балансе</p>
      </div>

      <div className="border-t border-slate-800 pt-4">
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-500">
          Купить Stars
        </p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { pack: "pack_100", label: "100" },
            { pack: "pack_500", label: "500" },
            { pack: "pack_1000", label: "1000" },
          ].map((p) => (
            <Button
              key={p.pack}
              variant="secondary"
              isDisabled={busy}
              onPress={() => handleCheckout(p.pack)}
              className="border border-amber-500/30 bg-amber-500/10 text-amber-300"
            >
              {p.label} ⭐
            </Button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          fullWidth
          isDisabled={busy}
          onPress={handleGrant}
          className="mt-3 text-slate-400"
        >
          Dev: +100 Stars
        </Button>
        {message && <p className="mt-2 text-center text-xs text-green-400">{message}</p>}
      </div>

      <div className="mt-4 border-t border-slate-800 pt-4">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          История
        </p>
        {loading && (
          <div className="flex justify-center py-4">
            <Spinner size="sm" />
          </div>
        )}
        <ul className="max-h-48 space-y-2 overflow-y-auto">
          {transactions.map((tx) => (
            <li
              key={tx.id}
              className="flex items-center justify-between rounded-xl bg-slate-800/50 px-3 py-2 text-sm"
            >
              <span className="truncate text-slate-300">{tx.description || tx.type}</span>
              <span className={tx.amount > 0 ? "text-green-400" : "text-red-400"}>
                {tx.amount > 0 ? "+" : ""}{tx.amount}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </HeroModal>
  );
}

export function StarsBadge({ balance, onClick }: { balance: number; onClick?: () => void }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      onPress={onClick}
      className="gap-1 rounded-full border-amber-500/30 bg-amber-500/15 text-amber-300"
    >
      <StarIcon className="h-3.5 w-3.5" />
      {balance}
    </Button>
  );
}
