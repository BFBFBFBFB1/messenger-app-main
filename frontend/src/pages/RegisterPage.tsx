import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Input, Label, TextField } from "@heroui/react";
import { AuthLayout } from "../components/AuthLayout";
import { FormAlert } from "../components/ui/FormAlert";
import { useAuthStore } from "../stores/authStore";

export function RegisterPage() {
  const navigate = useNavigate();
  const { register, loading, error, clearError } = useAuthStore();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");

  const doRegister = async () => {
    if (!email.trim() || !username.trim() || !displayName.trim() || password.length < 8) {
      return;
    }
    clearError();
    try {
      await register(email.trim(), username.trim(), password, displayName.trim());
      navigate("/", { replace: true });
    } catch {
      // error is stored in auth store
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await doRegister();
  };

  return (
    <AuthLayout
      title="Регистрация"
      subtitle="Создайте аккаунт для начала общения"
      alternateText="Уже есть аккаунт?"
      alternateLink="/login"
      alternateLabel="Войти"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <FormAlert status="danger" message={error} />}

        <TextField isRequired fullWidth>
          <Label>Имя</Label>
          <Input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Иван"
            autoComplete="name"
          />
        </TextField>

        <TextField isRequired fullWidth>
          <Label>Username</Label>
          <Input
            type="text"
            pattern="^[a-zA-Z0-9_]+$"
            minLength={3}
            maxLength={50}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ivan_dev"
            autoComplete="username"
          />
        </TextField>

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
            placeholder="минимум 8 символов"
            autoComplete="new-password"
          />
        </TextField>

        <Button
          type="submit"
          variant="primary"
          fullWidth
          isDisabled={loading}
          onPress={() => {
            void doRegister();
          }}
        >
          {loading ? "Регистрация…" : "Создать аккаунт"}
        </Button>
      </form>
    </AuthLayout>
  );
}
