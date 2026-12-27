import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Clock03Icon } from "@/lib/hugeicons";
import { Tick02Icon } from "@/lib/hugeicons";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { ChevronRightIcon } from "@/components/ui/chevron-right";
import type { ChevronRightIconHandle } from "@/components/ui/chevron-right";
import { Button } from "@/components/ui/button";
import { CopyIcon } from "@/components/ui/copy";
import type { CopyIconHandle } from "@/components/ui/copy";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ALLOWED_SENDER_VISIBLE_COUNT = 2;

const allowedSenderBadgeClass =
  "h-6 rounded-md border border-border/70 bg-muted/80 px-2 text-xs dark:bg-muted/60";

export const TimestampCell = ({
  icon,
  text,
  exactText,
  muted = false,
}: {
  icon: typeof Clock03Icon;
  text: string;
  exactText?: string;
  muted?: boolean;
}) => {
  const content = (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 text-[0.78rem] sm:text-xs",
        muted ? "text-muted-foreground" : "text-foreground"
      )}
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={1.9}
        className="-mt-px size-3.5 shrink-0 opacity-70"
      />
      <span className="truncate">{text}</span>
    </div>
  );

  if (!exactText) {
    return content;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<div className="w-fit cursor-default" />}>
        {content}
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {exactText}
      </TooltipContent>
    </Tooltip>
  );
};

export const UpdatingIndicator = () => (
  <div className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground">
    <span className="size-1.5 animate-pulse rounded-full bg-foreground/60" />
    Updating
  </div>
);

export const AddressLinkCell = ({
  address,
  addressId,
}: {
  address: string;
  addressId: string;
}) => {
  const [didCopyAddress, setDidCopyAddress] = React.useState(false);
  const copyResetTimeoutRef = React.useRef<number | null>(null);
  const copyIconRef = React.useRef<CopyIconHandle | null>(null);
  const openInboxIconRef = React.useRef<ChevronRightIconHandle | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyResetTimeoutRef.current !== null) {
        window.clearTimeout(copyResetTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyAddress = React.useCallback(async () => {
    if (!navigator.clipboard?.writeText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(address);
      setDidCopyAddress(true);

      if (copyResetTimeoutRef.current !== null) {
        window.clearTimeout(copyResetTimeoutRef.current);
      }

      copyResetTimeoutRef.current = window.setTimeout(() => {
        setDidCopyAddress(false);
      }, 1600);
    } catch {
      // Ignore copy failures silently.
    }
  }, [address]);

  return (
    <div className="flex items-center gap-1">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="cursor-pointer text-muted-foreground hover:text-foreground"
              aria-label="Copy address"
              onClick={() => void handleCopyAddress()}
              onMouseEnter={() => {
                copyIconRef.current?.startAnimation();
              }}
              onMouseLeave={() => {
                copyIconRef.current?.stopAnimation();
              }}
            />
          }
        >
          {didCopyAddress ? (
            <HugeiconsIcon
              icon={Tick02Icon}
              strokeWidth={2}
              className="size-3.5"
            />
          ) : (
            <CopyIcon ref={copyIconRef} size={14} aria-hidden="true" />
          )}
        </TooltipTrigger>
        <TooltipContent side="top">Copy address</TooltipContent>
      </Tooltip>
      <div className="min-w-0 flex-1">
        <div className="relative inline-flex max-w-full items-center">
          <Link
            className="block max-w-full truncate text-xs sm:text-sm hover:underline"
            to={`/inbox/${encodeURIComponent(addressId)}`}
          >
            {address}
          </Link>
          <Link
            className="mt-px pointer-events-none absolute top-1/2 left-[calc(100%+0.5rem)] hidden -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-sm bg-card/95 px-1 py-0.5 text-[11px] text-muted-foreground opacity-0 transition-all duration-150 hover:text-foreground lg:inline-flex sm:translate-x-1 sm:group-hover/row:pointer-events-auto sm:group-hover/row:translate-x-0 sm:group-hover/row:opacity-100 sm:focus-visible:pointer-events-auto sm:focus-visible:translate-x-0 sm:focus-visible:opacity-100"
            to={`/inbox/${encodeURIComponent(addressId)}`}
            tabIndex={-1}
            aria-hidden="true"
            onMouseEnter={() => {
              openInboxIconRef.current?.startAnimation();
            }}
            onMouseLeave={() => {
              openInboxIconRef.current?.stopAnimation();
            }}
          >
            Open
            <ChevronRightIcon
              ref={openInboxIconRef}
              aria-hidden="true"
              size={12}
            />
          </Link>
        </div>
      </div>
    </div>
  );
};

export const AllowedSendersBadges = ({
  domains,
}: {
  domains?: Array<string>;
}) => {
  const allowedDomains = domains?.filter(Boolean) ?? [];

  if (allowedDomains.length === 0) {
    return (
      <Badge
        variant="secondary"
        className={`${allowedSenderBadgeClass} min-w-24 justify-center text-muted-foreground`}
      >
        Any domain
      </Badge>
    );
  }

  const visibleDomains = allowedDomains.slice(0, ALLOWED_SENDER_VISIBLE_COUNT);
  const hiddenDomains = allowedDomains.slice(ALLOWED_SENDER_VISIBLE_COUNT);

  return (
    <div className="group flex flex-wrap items-center gap-1">
      {visibleDomains.map(domain => (
        <Badge
          key={domain}
          variant="secondary"
          className={allowedSenderBadgeClass}
        >
          <span className="max-w-[10rem] truncate">{domain}</span>
        </Badge>
      ))}
      {hiddenDomains.length > 0 ? (
        <HoverCard>
          <HoverCardTrigger
            delay={200}
            render={
              <Badge
                variant="secondary"
                className={`${allowedSenderBadgeClass} cursor-pointer`}
              />
            }
          >
            +{hiddenDomains.length}
          </HoverCardTrigger>
          <HoverCardContent align="start" className="w-64 p-0">
            <p className="border-b px-2 py-1.5 text-xs font-medium text-muted-foreground">
              Other allowed senders
            </p>
            <ScrollArea className="max-h-48">
              <div className="flex flex-wrap gap-1.5 p-2">
                {hiddenDomains.map(domain => (
                  <Badge
                    key={domain}
                    variant="secondary"
                    className={allowedSenderBadgeClass}
                  >
                    <span className="max-w-[12rem] truncate">{domain}</span>
                  </Badge>
                ))}
              </div>
            </ScrollArea>
          </HoverCardContent>
        </HoverCard>
      ) : null}
    </div>
  );
};

export const AllowedSendersBadgeSkeleton = () => (
  <Badge
    variant="secondary"
    className={`${allowedSenderBadgeClass} min-w-24 justify-center`}
  >
    <Skeleton className="h-3 w-16 rounded-sm" />
  </Badge>
);
