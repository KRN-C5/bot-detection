import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFallback, AuthShell } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <AuthShell mode="register" />
    </Suspense>
  );
}
