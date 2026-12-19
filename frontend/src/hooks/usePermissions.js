import { useSelector } from 'react-redux';

export function usePermissions() {
  const permissions = useSelector((state) => state.auth.permissions) || [];
  const roles = (useSelector((state) => state.auth.roles) || []).map((r) =>
    String(r?.code || r?.name || r).toUpperCase(),
  );
  const isAdmin =
    roles.includes('ADMIN') ||
    roles.includes('SUPER_ADMIN') ||
    roles.includes('ADMINISTRATOR');

  return {
    permissions,
    can: (permission) => isAdmin || permissions.includes(permission),
  };
}
