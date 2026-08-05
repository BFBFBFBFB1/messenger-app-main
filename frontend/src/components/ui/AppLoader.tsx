import { Spinner } from "@heroui/react";

export function AppLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner size="lg" color="accent" />
    </div>
  );
}
