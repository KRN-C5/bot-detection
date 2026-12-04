import type { Metadata } from "next";
import { InviteAccept } from "@/components/invite-accept";

export const metadata: Metadata = { title: "Join the Zesk team", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InviteAccept token={token} />;
}
