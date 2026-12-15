/** Permissions that can be granted by the standalone HR role editor. */
export function isHrPermission(key: string): boolean {
  return key.startsWith('payroll.') || ['nav.payroll', 'nav.users', 'users.view', 'users.manage', 'roles.view', 'roles.manage'].includes(key);
}
export function isHrRole(role: { legacyRole?: string | null; permissions?: string[] }): boolean {
  return !['owner', 'admin'].includes(role.legacyRole || '') && !!role.permissions?.length && role.permissions.every(isHrPermission);
}
