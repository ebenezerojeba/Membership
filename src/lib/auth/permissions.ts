/**
 * Role-based access control. Permissions are enforced on the server in
 * every route handler, server action and data-access function; the UI only
 * uses them to hide controls.
 */
export const PERMISSIONS = {
  "members.read": "View membership directory and member details",
  "members.read_phone": "See member phone numbers",
  "members.update": "Correct member records",
  "members.export": "Export member lists",
  "analytics.read": "View dashboards and analytics",
  "reports.generate": "Generate and download aggregate reports",
  "imports.read": "View import jobs and history",
  "imports.create": "Upload and analyse import files",
  "imports.commit": "Confirm and commit imports",
  "quality.read": "View data-quality issues",
  "quality.resolve": "Acknowledge and resolve data-quality issues",
  "geo.manage": "Verify geographic reference data",
  "content.manage": "Publish news, leadership and site content",
  "users.manage": "Create and manage administrator accounts",
  "audit.read": "View audit logs",
  "settings.manage": "Change platform settings",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type RoleKey = "SUPER_ADMIN" | "ADMIN" | "DATA_OFFICER" | "VIEWER";

export const SYSTEM_ROLES: { key: RoleKey; name: string; description: string; rank: number; permissions: Permission[] }[] = [
  {
    key: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Full platform administration, including users, roles and settings.",
    rank: 100,
    permissions: ALL_PERMISSIONS,
  },
  {
    key: "ADMIN",
    name: "Admin",
    description: "Membership management, imports, analytics, reports and content.",
    rank: 75,
    permissions: [
      "members.read",
      "members.read_phone",
      "members.update",
      "members.export",
      "analytics.read",
      "reports.generate",
      "imports.read",
      "imports.create",
      "imports.commit",
      "quality.read",
      "quality.resolve",
      "geo.manage",
      "content.manage",
      "users.manage",
      "audit.read",
    ],
  },
  {
    key: "DATA_OFFICER",
    name: "Data Officer",
    description: "Membership review, permitted corrections and data-quality work.",
    rank: 50,
    permissions: ["members.read", "members.read_phone", "members.update", "analytics.read", "imports.read", "imports.create", "quality.read", "quality.resolve"],
  },
  {
    key: "VIEWER",
    name: "Viewer",
    description: "Read-only access to approved membership records and analytics.",
    rank: 10,
    permissions: ["members.read", "analytics.read"],
  },
];

export function roleDef(key: string) {
  return SYSTEM_ROLES.find((r) => r.key === key);
}

/** Member fields a user with members.update may correct. */
export const EDITABLE_MEMBER_FIELDS = ["firstName", "middleName", "lastName", "phone", "lga", "ward", "registrationDate"] as const;
export type EditableMemberField = (typeof EDITABLE_MEMBER_FIELDS)[number];
