import type { DB, User, StaffPermissions } from "@/lib/types";

export const can = (db: DB, user: User, perm: keyof StaffPermissions) => user.role === "admin" || db.settings.staff[perm];
