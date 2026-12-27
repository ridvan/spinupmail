import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const PAGE_SIZE = 10;

export const AdminTableShell = ({
  columns,
  loading,
  children,
}: {
  columns: Array<string>;
  loading: boolean;
  children: ReactNode;
}) => (
  <div className="rounded-lg border border-border/70">
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map(column => (
            <TableHead key={column}>{column}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? <SkeletonRows columns={columns.length} /> : children}
      </TableBody>
    </Table>
  </div>
);

export const SkeletonRows = ({ columns }: { columns: number }) => (
  <>
    {Array.from({ length: 5 }).map((_, rowIndex) => (
      <TableRow key={rowIndex}>
        {Array.from({ length: columns }).map((__, columnIndex) => (
          <TableCell key={columnIndex}>
            <Skeleton className="h-5 w-full max-w-32" />
          </TableCell>
        ))}
      </TableRow>
    ))}
  </>
);

export const PaginationFooter = ({
  page,
  totalPages,
  onPrevious,
  onNext,
}: {
  page: number;
  totalPages: number;
  onPrevious: () => void;
  onNext: () => void;
}) => (
  <div className="flex items-center justify-end gap-2">
    <span className="text-xs text-muted-foreground">
      Page {page}
      {totalPages > 0 ? ` of ${totalPages}` : ""}
    </span>
    <Button
      variant="outline"
      size="sm"
      disabled={page <= 1}
      onClick={onPrevious}
    >
      Previous
    </Button>
    <Button
      variant="outline"
      size="sm"
      disabled={totalPages === 0 || page >= totalPages}
      onClick={onNext}
    >
      Next
    </Button>
  </div>
);
