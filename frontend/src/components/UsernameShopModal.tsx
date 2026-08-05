import { useEffect, useState } from "react";
import { Button, Card, Spinner } from "@heroui/react";
import { api } from "../api/client";
import type { PremiumUsernameItem } from "../types/username";
import type { User } from "../types/user";
import { FormAlert } from "./ui/FormAlert";
import { HeroModal } from "./ui/HeroModal";

export function UsernameShopModal({
  balance,
  onClose,
  onPurchased,
}: {
  balance: number;
  onClose: () => void;
  onPurchased: (user: User) => void;
}) {
  const [items, setItems] = useState<PremiumUsernameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getUsernameCatalog().then(setItems).finally(() => setLoading(false));
  }, []);

  const handleBuy = async (item: PremiumUsernameItem) => {
    if (balance < item.price_stars) {
      setError("Недостаточно Stars");
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const user = await api.purchaseUsername(item.id);
      onPurchased(user);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка покупки");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <HeroModal
      open
      onClose={onClose}
      title="Магазин username"
      size="lg"
    >
      <p className="mb-4 text-xs text-slate-400">Баланс: {balance} Stars</p>

      {error && <FormAlert status="danger" message={error} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {loading && (
          <div className="col-span-full flex justify-center py-8">
            <Spinner size="sm" />
          </div>
        )}
        {items.map((item) => (
          <Card
            key={item.id}
            className={
              item.tier === "rare"
                ? "border-purple-500/40 bg-purple-500/10 p-4"
                : "p-4"
            }
          >
            <Card.Content className="p-0">
              <p className="font-mono text-sm font-semibold">@{item.username}</p>
              {item.tier === "rare" && (
                <span className="mt-1 inline-block text-[10px] uppercase text-purple-300">
                  rare
                </span>
              )}
              <p className="mt-2 text-sm text-amber-400">{item.price_stars} ⭐</p>
              <Button
                variant="primary"
                size="sm"
                fullWidth
                className="mt-3"
                isDisabled={busyId === item.id || balance < item.price_stars}
                onPress={() => handleBuy(item)}
              >
                Купить
              </Button>
            </Card.Content>
          </Card>
        ))}
        {!loading && items.length === 0 && (
          <p className="col-span-full text-sm text-slate-500">Нет доступных имён</p>
        )}
      </div>
    </HeroModal>
  );
}
