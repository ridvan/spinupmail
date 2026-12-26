import {
  Alert02Icon,
  DashboardSquare01Icon,
  FolderIcon,
  Key01Icon,
  LeftToRightListDashIcon,
  UserMultiple02Icon,
} from "@/lib/hugeicons";
import { HashTabsPage } from "@/components/layout/hash-tabs-page";
import { AdminOverviewPanel } from "@/features/admin/components/admin-overview-panel";
import { AdminUsersPanel } from "@/features/admin/components/admin-users-panel";
import { AdminOrganizationsPanel } from "@/features/admin/components/admin-organizations-panel";
import { AdminAnomaliesPanel } from "@/features/admin/components/admin-anomalies-panel";
import { AdminApiKeysPanel } from "@/features/admin/components/admin-api-keys-panel";
import { AdminAuditPanel } from "@/features/admin/components/admin-audit-panel";

const adminSections = [
  {
    id: "overview",
    label: "Overview",
    icon: DashboardSquare01Icon,
    content: <AdminOverviewPanel />,
  },
  {
    id: "users",
    label: "Users",
    icon: UserMultiple02Icon,
    content: <AdminUsersPanel />,
  },
  {
    id: "organizations",
    label: "Organizations",
    icon: FolderIcon,
    content: <AdminOrganizationsPanel />,
  },
  {
    id: "anomalies",
    label: "Anomalies",
    icon: Alert02Icon,
    content: <AdminAnomaliesPanel />,
  },
  {
    id: "api-keys",
    label: "API Keys",
    icon: Key01Icon,
    content: <AdminApiKeysPanel />,
  },
  {
    id: "audit",
    label: "Audit",
    icon: LeftToRightListDashIcon,
    content: <AdminAuditPanel />,
  },
];

export const AdminPage = () => {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <HashTabsPage
        ariaLabel="Admin sections"
        defaultSection="overview"
        sections={adminSections}
      />
    </div>
  );
};
