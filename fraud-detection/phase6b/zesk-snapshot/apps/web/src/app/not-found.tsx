import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/primitives";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-5">
      <div className="max-w-md text-center">
        <div className="flex justify-center">
          <Logo />
        </div>
        <p className="mt-8 text-sm font-medium text-muted">Error 404</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-ink">This page isn&apos;t in the ledger.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted">
          The campaign may have closed, or the link is wrong. The marketplace is still open.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild variant="primary">
            <Link href="/discover">Browse campaigns</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
