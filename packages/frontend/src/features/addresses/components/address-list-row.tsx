import * as React from "react";
import { Calendar03Icon, Clock03Icon } from "@/lib/hugeicons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteIcon } from "@/components/ui/delete";
import type { DeleteIconHandle } from "@/components/ui/delete";
import { SquarePenIcon } from "@/components/ui/square-pen";
import type { SquarePenIconHandle } from "@/components/ui/square-pen";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { TableCell, TableRow } from "@/components/ui/table";
import type { EmailAddress } from "@/lib/api";
import {
  AddressLinkCell,
  AllowedSendersBadges,
  TimestampCell,
} from "@/features/addresses/components/address-list-cells";
import {
  formatExactDateTime,
  formatRelativeTimestamp,
} from "@/features/addresses/lib/format-timestamps";

type AddressRowActionsProps = {
  address: EmailAddress;
  isDeletePending: boolean;
  disabled?: boolean;
  onEdit: (address: EmailAddress) => void;
  onDelete: (address: EmailAddress) => void;
};

const AddressRowActions = ({
  address,
  isDeletePending,
  disabled = false,
  onEdit,
  onDelete,
}: AddressRowActionsProps) => {
  const editIconRef = React.useRef<SquarePenIconHandle>(null);
  const deleteIconRef = React.useRef<DeleteIconHandle>(null);

  return (
    <TableCell className="text-right">
      <div className="flex items-center justify-end gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={disabled}
                className="cursor-pointer disabled:cursor-not-allowed"
                aria-label={`Edit ${address.address}`}
                onMouseEnter={() => {
                  editIconRef.current?.startAnimation();
                }}
                onMouseLeave={() => {
                  editIconRef.current?.stopAnimation();
                }}
                onClick={() => onEdit(address)}
              />
            }
          >
            <SquarePenIcon ref={editIconRef} size={16} aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="top">Edit</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={disabled || isDeletePending}
                className="cursor-pointer disabled:cursor-not-allowed"
                aria-label={`Delete ${address.address}`}
                onMouseEnter={() => {
                  deleteIconRef.current?.startAnimation();
                }}
                onMouseLeave={() => {
                  deleteIconRef.current?.stopAnimation();
                }}
                onClick={() => onDelete(address)}
              />
            }
          >
            <DeleteIcon ref={deleteIconRef} size={16} aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="top">Delete</TooltipContent>
        </Tooltip>
      </div>
    </TableCell>
  );
};

type AddressTableRowProps = {
  address: EmailAddress;
  timeZone: string;
  canManageIntegrations: boolean;
  isDeletePending: boolean;
  onEdit: (address: EmailAddress) => void;
  onDelete: (address: EmailAddress) => void;
};

export const AddressTableRow = React.memo(
  ({
    address,
    timeZone,
    canManageIntegrations,
    isDeletePending,
    onEdit,
    onDelete,
  }: AddressTableRowProps) => {
    const addressIntegrations = address.integrations ?? [];

    return (
      <TableRow className="group/row transition-colors hover:bg-muted/30">
        <TableCell className="max-w-56 font-medium">
          <AddressLinkCell address={address.address} addressId={address.id} />
        </TableCell>
        <TableCell>
          <TimestampCell
            icon={Calendar03Icon}
            exactText={formatExactDateTime(address.createdAt, timeZone)}
            text={formatRelativeTimestamp(address.createdAt, timeZone)}
          />
        </TableCell>
        <TableCell>
          {address.lastReceivedAt ? (
            <TimestampCell
              icon={Clock03Icon}
              exactText={formatExactDateTime(address.lastReceivedAt, timeZone)}
              text={formatRelativeTimestamp(address.lastReceivedAt, timeZone)}
            />
          ) : (
            <TimestampCell icon={Clock03Icon} text="No activity yet" muted />
          )}
        </TableCell>
        <TableCell className="max-w-72">
          <AllowedSendersBadges domains={address.allowedFromDomains} />
        </TableCell>
        <TableCell>
          {addressIntegrations.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {addressIntegrations.map(integration => (
                <Badge
                  key={`${address.id}:${integration.id}`}
                  variant="secondary"
                >
                  {integration.name}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">
              {canManageIntegrations ? "Not connected" : "None"}
            </span>
          )}
        </TableCell>
        <AddressRowActions
          address={address}
          isDeletePending={isDeletePending}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </TableRow>
    );
  }
);

AddressTableRow.displayName = "AddressTableRow";
