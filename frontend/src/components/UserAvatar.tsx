import type { User } from "../types/user";

export function UserAvatar({
  user,
  name,
  avatarUrl,
  size = "md",
  className = "",
}: {
  user?: User | null;
  name?: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  className?: string;
}) {
  const displayName = name ?? user?.display_name ?? "?";
  const url = avatarUrl ?? user?.avatar_url ?? null;

  const sizeClass =
    size === "sm"
      ? "h-9 w-9 text-sm"
      : size === "lg"
        ? "h-10 w-10 text-sm"
        : size === "xl"
          ? "h-16 w-16 text-lg"
          : size === "2xl"
            ? "h-28 w-28 text-3xl"
            : "h-10 w-10 text-sm";

  if (url) {
    return (
      <img
        src={url}
        alt={displayName}
        className={`${sizeClass} shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-indigo-600 font-medium ${className}`}
    >
      {displayName.charAt(0).toUpperCase()}
    </div>
  );
}
