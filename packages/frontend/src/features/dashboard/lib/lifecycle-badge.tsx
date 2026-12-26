import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  formatDateTime,
  formatRelativeExpiry,
} from "@/features/dashboard/lib/recent-activity";

export const getLifecycleBadge = (
  expiresAt: string | null,
  timeZone: string
) => {
  if (!expiresAt) {
    return <Badge variant="secondary">Active</Badge>;
  }

  const expiresAtMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresAtMs)) {
    return <Badge variant="outline">Expiring</Badge>;
  }

  const relativeLabel = formatRelativeExpiry(expiresAt);
  const exactLabel = formatDateTime(expiresAt, timeZone);
  const badge =
    expiresAtMs <= Date.now() ? (
      <Badge variant="destructive">{relativeLabel ?? "Expired"}</Badge>
    ) : (
      <Badge variant="outline">{relativeLabel ?? "Expiring"}</Badge>
    );

  return (
    <Tooltip>
      <TooltipTrigger render={<div className="w-fit cursor-default" />}>
        {badge}
      </TooltipTrigger>
      <TooltipContent side="top">{exactLabel}</TooltipContent>
    </Tooltip>
  );
};
