import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFallback, AuthShell } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <AuthShell mode="login" />
    </Suspense>
  );
}
