import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card, Link as HeroLink } from "@heroui/react";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  alternateText: string;
  alternateLink: string;
  alternateLabel: string;
}

export function AuthLayout({
  title,
  subtitle,
  children,
  alternateText,
  alternateLink,
  alternateLabel,
}: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-2xl font-bold shadow-lg shadow-indigo-500/30">
            M
          </div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm text-slate-400">{subtitle}</p>
        </div>

        <Card className="p-6 shadow-xl">
          <Card.Content>{children}</Card.Content>
        </Card>

        <p className="mt-6 text-center text-sm text-slate-400">
          {alternateText}{" "}
          <Link to={alternateLink}>
            <HeroLink className="text-indigo-400">{alternateLabel}</HeroLink>
          </Link>
        </p>
      </div>
    </div>
  );
}
