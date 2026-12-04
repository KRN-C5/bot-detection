"use client";

import { use } from "react";
import * as React from "react";
import { SubmissionWorkspace } from "@/components/video/workspace";

export default function SubmissionWorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <React.Suspense fallback={<div className="page page-wide" aria-busy="true"><div className="skeleton h-64 rounded-2xl" /></div>}>
      <SubmissionWorkspace id={id} section="admin" backHref="/admin/submissions" backLabel="Submissions" />
    </React.Suspense>
  );
}
