import { apiClient } from "../../services/apiClient.js";

export const usersApi = {
  getAllUsers: (config = {}) =>
    apiClient.get("/users", config),

  getAccessList: (config = {}) =>
    apiClient.get("/users/access-list", config),

  getUsersRoleAccess: (config = {}) =>
    apiClient.get("/users/role-access", config),

  toggleUserStatus: (userId, isActive) =>
    apiClient.patch(`/users/${userId}/status`, { isActive }),

  reassignLeads: (payload) =>
    apiClient.post("/applications/reassign-leads", payload),

  //for roles
  getRoles: (config = {}) =>
    apiClient.get("/roles", config),

  createUser: (payload) =>
    apiClient.post("/users", payload),

  updateUser: (
    userId,
    payload,
  ) =>
    apiClient.patch(
      `/users/${userId}`,
      payload,
    ),

  deleteUser: (userId) =>
  apiClient.delete(
    `/users/${userId}`,
  ),

  resetUserSelfie: (userId) =>
    apiClient.delete(`/users/${userId}/selfie`),

  // Permissions
  getPermissions: (config = {}) =>
    apiClient.get(
      "/permissions",
      config,
    ),

  getRolePermissions: (
    roleId,
    config = {},
  ) =>
    apiClient.get(
      `/roles/${roleId}/permissions`,
      config,
    ),

  updateRolePermissions: (
    roleId,
    permissionIds,
  ) =>
    apiClient.put(
      `/roles/${roleId}/permissions`,
      {
        permissionIds,
      },
    ),
};