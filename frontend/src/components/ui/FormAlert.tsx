import { Alert } from "@heroui/react";

export function FormAlert({
  status,
  message,
}: {
  status: "danger" | "success" | "warning";
  message: string;
}) {
  return (
    <Alert status={status} className="mb-4">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Description>{message}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
