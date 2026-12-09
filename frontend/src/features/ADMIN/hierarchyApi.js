import { apiClient } from "../../services/apiClient.js";

export const hierarchyApi = {
  getCountries: (includeInactive = false) =>
    apiClient.get("/hierarchy/countries", {
      params: { includeInactive },
    }),

  createCountry: (payload) =>
    apiClient.post("/hierarchy/countries", payload),

  updateCountry: (id, payload) =>
    apiClient.patch(`/hierarchy/countries/${id}`, payload),

  getStates: (countryId, includeInactive = false) =>
    apiClient.get("/hierarchy/states", {
      params: {
        ...(countryId ? { countryId } : {}),
        includeInactive,
      },
    }),

  createState: (payload) =>
    apiClient.post("/hierarchy/states", payload),

  updateState: (id, payload) =>
    apiClient.patch(`/hierarchy/states/${id}`, payload),

  getReportingManagers: ({ roleCode, stateId, countryId, excludeUserId } = {}) =>
    apiClient.get("/hierarchy/reporting-managers", {
      params: {
        ...(roleCode ? { roleCode } : {}),
        ...(stateId ? { stateId } : {}),
        ...(countryId ? { countryId } : {}),
        ...(excludeUserId ? { excludeUserId } : {}),
      },
    }),

  getTree: ({ countryId, stateId } = {}) =>
    apiClient.get("/hierarchy/tree", {
      params: {
        ...(countryId ? { countryId } : {}),
        ...(stateId ? { stateId } : {}),
      },
    }),

  getMyTeam: () => apiClient.get("/hierarchy/my-team"),

  reassignManager: (payload) =>
    apiClient.post("/hierarchy/reassign-manager", payload),
};
