import * as React from "react";
import type { Clock03Icon } from "@/lib/hugeicons";
import { Tick02Icon } from "@/lib/hugeicons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { ChevronRightIcon } from "@/components/ui/chevron-right";
import type { ChevronRightIconHandle } from "@/components/ui/chevron-right";
import { CopyIcon } from "@/components/ui/copy";
import type { CopyIconHandle } from "@/components/ui/copy";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Link } from "react-router";
import { cn } from "@/lib/utils";

const highlightAddressMatch = (address: string, query: string) => {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return address;
  }

  const lowerAddress = address.toLowerCase();
  const lowerQuery = normalizedQuery.toLowerCase();
  const firstMatchIndex = lowerAddress.indexOf(lowerQuery);

  if (firstMatchIndex === -1) {
    return address;
  }

  const segments: Array<React.ReactNode> = [];
  let cursor = 0;
  let matchCount = 0;

  while (cursor < address.length) {
    const matchIndex = lowerAddress.indexOf(lowerQuery, cursor);

    if (matchIndex === -1) {
      if (cursor < address.length) {
        segments.push(
          <React.Fragment key={`text-${cursor}`}>
            {address.slice(cursor)}
          </React.Fragment>
        );
      }
      break;
    }

    if (matchIndex > cursor) {
      segments.push(
        <React.Fragment key={`text-${cursor}`}>
          {address.slice(cursor, matchIndex)}
        </React.Fragment>
      );
    }

    const matchedText = address.slice(
      matchIndex,
      matchIndex + normalizedQuery.length
    );

    segments.push(
      <mark
        key={`match-${matchIndex}-${matchCount}`}
        className="rounded-sm bg-primary/15 px-0.5 text-foreground"
      >
        {matchedText}
      </mark>
    );

    cursor = matchIndex + normalizedQuery.length;
    matchCount += 1;
  }

  return segments;
};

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
        className="size-3.5 shrink-0 opacity-70 -mt-px"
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
      <TooltipContent side="top">{exactText}</TooltipContent>
    </Tooltip>
  );
};

export const UpdatingIndicator = () => (
  <div
    className={cn(
      "inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground"
    )}
  >
    <span className="size-1.5 rounded-full bg-foreground/60 animate-pulse" />
    Updating
  </div>
);

export const RecentAddressLinkCell = ({
  address,
  addressId,
  filterQuery,
}: {
  address: string;
  addressId: string;
  filterQuery: string;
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
    <div className="flex items-center gap-1 pl-3">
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
            {highlightAddressMatch(address, filterQuery)}
          </Link>
          <Link
            className="mt-px pointer-events-none absolute top-1/2 left-[calc(100%+0.5rem)] inline-flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-sm bg-card/95 px-1 py-0.5 text-[11px] text-muted-foreground opacity-0 transition-all duration-150 hover:text-foreground sm:translate-x-1 sm:group-hover/row:pointer-events-auto sm:group-hover/row:translate-x-0 sm:group-hover/row:opacity-100 sm:focus-visible:pointer-events-auto sm:focus-visible:translate-x-0 sm:focus-visible:opacity-100"
            to={`/inbox/${encodeURIComponent(addressId)}`}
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
