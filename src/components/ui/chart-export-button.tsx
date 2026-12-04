"use client";

import { Download, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getDashboardLabels } from "@/lib/i18n/dashboard";

const labels = getDashboardLabels();

export function ChartExportButton({
  exporting,
  onExport,
}: {
  exporting: boolean;
  onExport: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      type="button"
      onClick={onExport}
      disabled={exporting}
      className="gap-2"
    >
      {exporting ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
      {exporting ? labels.chartExporting : labels.chartDownload}
    </Button>
  );
}
