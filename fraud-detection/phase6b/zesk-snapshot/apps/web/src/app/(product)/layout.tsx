import { ProductShell } from "@/components/shell";

/**
 * Everything under (product) is the application: Discover, campaign pages and
 * the creator, brand and admin workspaces. They share one shell and the neutral
 * light / dark theme. The landing page lives outside this group on purpose.
 */
export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return <ProductShell>{children}</ProductShell>;
}
