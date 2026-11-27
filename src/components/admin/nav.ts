import type { Permission } from "@/lib/auth/permissions";

export type NavItem = { href: string; label: string; icon: string; perm?: Permission; exact?: boolean };
export type NavGroup = { label: string; items: NavItem[] };

export const ADMIN_NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: "LayoutDashboard", exact: true },
      { href: "/admin/members", label: "Membership Directory", icon: "Users", perm: "members.read" },
      { href: "/admin/geography", label: "Geographic Explorer", icon: "Map", perm: "analytics.read" },
      { href: "/admin/analytics", label: "Analytics", icon: "ChartNoAxesCombined", perm: "analytics.read" },
      { href: "/admin/reports", label: "Reports", icon: "FileBarChart", perm: "reports.generate" },
    ],
  },
  {
    label: "Data",
    items: [
      { href: "/admin/imports/new", label: "Data Import", icon: "UploadCloud", perm: "imports.create" },
      { href: "/admin/imports", label: "Import History", icon: "History", perm: "imports.read", exact: true },
      { href: "/admin/quality", label: "Data Quality", icon: "ShieldCheck", perm: "quality.read" },
    ],
  },
  {
    label: "Administration",
    items: [
      { href: "/admin/content", label: "News & Content", icon: "Newspaper", perm: "content.manage" },
      { href: "/admin/users", label: "User Management", icon: "UserCog", perm: "users.manage" },
      { href: "/admin/audit", label: "Audit Logs", icon: "ScrollText", perm: "audit.read" },
      { href: "/admin/settings", label: "Settings", icon: "Settings" },
    ],
  },
];
