"use client";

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
      aria-label={exporting ? labels.chartExporting : labels.chartDownload}
      className="text-xs"
    >
      {exporting ? "..." : "PNG"}
    </Button>
  );
}
