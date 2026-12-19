import { apiClient } from "../../services/apiClient.js";

const TAB_ENDPOINTS = {
  rm_cases: "/reports/cases",
  user_work: "/reports/user-work",
  locks_unlocks: "/reports/locks",
  bm_partner: "/reports/bm-partner",
  hub_spoke: "/reports/hub-spoke",
  field_visits: "/reports/field-visits",
  aging_sla: "/reports/aging-sla",
  claims_leaves: "/reports/claims-leaves",
  team_access: "/reports/team-access",
  scorecard: "/reports/scorecard",
};

export const reportsApi = {
  getSummary: (params = {}, config = {}) =>
    apiClient.get("/reports/summary", { ...config, params }),

  getTabReport: (tabId, params = {}, config = {}) => {
    const endpoint = TAB_ENDPOINTS[tabId] || TAB_ENDPOINTS.rm_cases;
    return apiClient.get(endpoint, { ...config, params });
  },

  saveMonthlyTarget: (payload = {}) =>
    apiClient.post("/reports/targets", payload),

  exportCsv: (tabId, params = {}) =>
    apiClient.get("/reports/export", {
      params: { ...params, tab: tabId },
      responseType: "blob",
    }),
};

export default reportsApi;
