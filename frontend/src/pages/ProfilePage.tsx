import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Input,
  Label,
  Link as HeroLink,
  Spinner,
  Switch,
  TextField,
} from "@heroui/react";
import { api } from "../api/client";
import { StarsBadge, StarsWalletModal } from "../components/StarsWalletModal";
import { UsernameShopModal } from "../components/UsernameShopModal";
import { FormAlert } from "../components/ui/FormAlert";
import { requestDesktopPermission } from "../lib/notificationService";
import { useAuthStore } from "../stores/authStore";

function AvatarPreview({
  name,
  avatarUrl,
  size = "lg",
}: {
  name: string;
  avatarUrl: string | null;
  size?: "lg" | "xl";
}) {
  const sizeClass = size === "xl" ? "h-24 w-24 text-2xl" : "h-16 w-16 text-lg";
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} rounded-full object-cover`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} flex items-center justify-center rounded-full bg-indigo-600 font-medium`}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 px-4 py-3">
      <div>
        <p className="text-sm text-slate-200">{label}</p>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
      <Switch isSelected={checked} onChange={onChange}>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch>
    </div>
  );
}

export function ProfilePage() {
  const { user, setUser } = useAuthStore();
  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar_url ?? null);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<"ok" | "bad" | "checking" | null>(null);
  const [canChangeUsername, setCanChangeUsername] = useState(true);
  const [nextChangeAt, setNextChangeAt] = useState<string | null>(null);
  const [showWallet, setShowWallet] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(user?.notify_sound_enabled ?? true);
  const [toastEnabled, setToastEnabled] = useState(user?.notify_toast_enabled ?? true);
  const [desktopEnabled, setDesktopEnabled] = useState(user?.notify_desktop_enabled ?? false);
  const [callSoundEnabled, setCallSoundEnabled] = useState(user?.notify_call_sound_enabled ?? true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api.getUsernameCooldown().then((r) => {
      setCanChangeUsername(r.can_change);
      setNextChangeAt(r.next_change_at ?? null);
    });
  }, [user?.username]);

  const debouncedCheckUsername = useCallback((value: string) => {
    if (checkTimer.current) clearTimeout(checkTimer.current);
    if (!value || value === user?.username) {
      setUsernameStatus(value === user?.username ? "ok" : null);
      return;
    }
    setUsernameStatus("checking");
    checkTimer.current = setTimeout(async () => {
      try {
        const res = await api.checkUsername(value);
        setUsernameStatus(res.available ? "ok" : "bad");
      } catch {
        setUsernameStatus("bad");
      }
    }, 400);
  }, [user?.username]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUploadingAvatar(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await api.uploadAvatar(file);
      setUser(updated);
      setAvatarPreview(updated.avatar_url);
      setMessage("Аватар обновлён");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки аватара");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const saveSettings = async (patch: {
    notify_sound_enabled?: boolean;
    notify_toast_enabled?: boolean;
    notify_desktop_enabled?: boolean;
    notify_call_sound_enabled?: boolean;
  }) => {
    const updated = await api.updateSettings(patch);
    if (user) {
      setUser({ ...user, ...updated });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      let updated = await api.updateProfile({ display_name: displayName });
      if (username !== user?.username && canChangeUsername && usernameStatus === "ok") {
        updated = await api.changeUsername(username);
      }
      setUser(updated);
      setMessage("Профиль обновлён");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  };

  const balance = user?.stars_balance ?? 0;

  return (
    <div className="mx-auto max-w-lg px-4 py-8">
      <Link to="/">
        <HeroLink className="text-sm">← Назад</HeroLink>
      </Link>

      <div className="mt-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Профиль</h1>
          <p className="mt-1 text-sm text-slate-400">{user?.email}</p>
        </div>
        <StarsBadge balance={balance} onClick={() => setShowWallet(true)} />
      </div>

      <div className="mt-4 flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          onPress={() => setShowWallet(true)}
          className="border-amber-500/30 text-amber-300"
        >
          Кошелёк Stars
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => setShowShop(true)}
          className="border-purple-500/30 text-purple-300"
        >
          Магазин @username
        </Button>
      </div>

      <div className="mt-8 flex items-center gap-6">
        <AvatarPreview
          name={displayName || user?.display_name || "?"}
          avatarUrl={avatarPreview}
          size="xl"
        />
        <div className="space-y-2">
          <Button
            variant="primary"
            onPress={() => fileInputRef.current?.click()}
            isDisabled={uploadingAvatar}
          >
            {uploadingAvatar ? "Загрузка…" : "Загрузить фото"}
          </Button>
          {avatarPreview && (
            <Button
              variant="outline"
              onPress={async () => {
                const updated = await api.updateProfile({ avatar_url: null });
                setUser(updated);
                setAvatarPreview(null);
              }}
            >
              Удалить аватар
            </Button>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleAvatarChange}
        />
      </div>

      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        {message && <FormAlert status="success" message={message} />}
        {error && <FormAlert status="danger" message={error} />}

        <TextField isRequired fullWidth>
          <Label>Отображаемое имя</Label>
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </TextField>

        <TextField fullWidth>
          <Label>Username</Label>
          <div className="relative">
            <Input
              value={username}
              isDisabled={!canChangeUsername}
              onChange={(e) => {
                const v = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
                setUsername(v);
                debouncedCheckUsername(v);
              }}
              className="pl-6"
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">@</span>
            {usernameStatus === "ok" && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-green-400">✓</span>
            )}
            {usernameStatus === "bad" && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-red-400">✕</span>
            )}
            {usernameStatus === "checking" && (
              <Spinner size="sm" className="absolute right-3 top-1/2 -translate-y-1/2" />
            )}
          </div>
          {!canChangeUsername && nextChangeAt && (
            <p className="mt-1 text-xs text-slate-500">
              Смена доступна после {new Date(nextChangeAt).toLocaleDateString("ru-RU")}
            </p>
          )}
        </TextField>

        <Button type="submit" variant="primary" isDisabled={saving}>
          {saving ? "Сохранение…" : "Сохранить"}
        </Button>
      </form>

      <div className="mt-10 space-y-2">
        <h2 className="text-sm font-medium text-slate-300">Уведомления и звуки</h2>
        <Toggle
          label="Звук сообщений"
          checked={soundEnabled}
          onChange={async (v) => {
            setSoundEnabled(v);
            await saveSettings({ notify_sound_enabled: v });
          }}
        />
        <Toggle
          label="Всплывающие уведомления"
          checked={toastEnabled}
          onChange={async (v) => {
            setToastEnabled(v);
            await saveSettings({ notify_toast_enabled: v });
          }}
        />
        <Toggle
          label="Уведомления в браузере"
          description="Когда вкладка в фоне"
          checked={desktopEnabled}
          onChange={async (v) => {
            if (v) await requestDesktopPermission();
            setDesktopEnabled(v);
            await saveSettings({ notify_desktop_enabled: v });
          }}
        />
        <Toggle
          label="Звук звонков"
          checked={callSoundEnabled}
          onChange={async (v) => {
            setCallSoundEnabled(v);
            await saveSettings({ notify_call_sound_enabled: v });
          }}
        />
      </div>

      {showWallet && (
        <StarsWalletModal
          balance={balance}
          onClose={() => setShowWallet(false)}
          onBalanceChange={(b) => user && setUser({ ...user, stars_balance: b })}
        />
      )}
      {showShop && (
        <UsernameShopModal
          balance={balance}
          onClose={() => setShowShop(false)}
          onPurchased={(u) => {
            setUser(u);
            setUsername(u.username);
            setShowShop(false);
            setMessage(`Username @${u.username} куплен!`);
          }}
        />
      )}
    </div>
  );
}
