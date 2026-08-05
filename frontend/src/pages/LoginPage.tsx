import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Input, Label, TextField } from "@heroui/react";
import { AuthLayout } from "../components/AuthLayout";
import { FormAlert } from "../components/ui/FormAlert";
import { useAuthStore } from "../stores/authStore";

export function LoginPage() {
  const navigate = useNavigate();
  const { login, loading, error, clearError } = useAuthStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const doLogin = async () => {
    if (!email.trim() || !password) return;
    clearError();
    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch {
      // error is stored in auth store
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await doLogin();
  };

  return (
    <AuthLayout
      title="Вход"
      subtitle="Войдите в свой аккаунт"
      alternateText="Нет аккаунта?"
      alternateLink="/register"
      alternateLabel="Зарегистрироваться"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FormAlert status="danger" message={error} />}

        <TextField isRequired fullWidth>
          <Label>Email</Label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </TextField>

        <TextField isRequired fullWidth>
          <Label>Пароль</Label>
          <Input
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </TextField>

        <Button
          type="submit"
          variant="primary"
          fullWidth
          isDisabled={loading || !email.trim() || password.length < 8}
          onPress={() => {
            void doLogin();
          }}
        >
          {loading ? "Вход…" : "Войти"}
        </Button>
      </form>
    </AuthLayout>
  );
}
