"use client";

import { notFound } from "next/navigation";
import { use } from "react";
import { AuditModule, BrandsModule, CampaignsModule, LedgerModule, PayoutsModule, ReportsModule, SettingsModule, SubmissionsModule, UsersModule } from "@/components/admin/modules";
import { TeamModule } from "@/components/admin/team";

const MODULES: Record<string, () => React.ReactNode> = {
  campaigns: CampaignsModule,
  submissions: SubmissionsModule,
  users: UsersModule,
  brands: BrandsModule,
  payouts: PayoutsModule,
  ledger: LedgerModule,
  reports: ReportsModule,
  team: TeamModule,
  settings: SettingsModule,
  audit: AuditModule,
};

export default function AdminModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = use(params);
  const Module = MODULES[module];
  if (!Module) notFound();
  return <Module />;
}
