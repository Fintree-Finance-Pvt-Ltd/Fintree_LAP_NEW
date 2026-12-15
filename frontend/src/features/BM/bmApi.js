import { apiClient } from "../../services/apiClient.js";

export const bmApi = {
  getQueue: (config = {}) =>
    apiClient.get("/bm-reviews/queue", config),

  getApproved: (config = {}) =>
    apiClient.get("/bm-reviews/approved", config),

  getChargesApproved: (config = {}) =>
    apiClient.get("/bm-reviews/charges-approved", config),

  getByApplicationId: (applicationId, config = {}) =>
    apiClient.get(`/bm-reviews/application/${applicationId}`, config),

  saveDraft: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/draft`, payload),

  submitDecision: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/decision`, payload),

  raiseQuery: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/raise-query`, payload),

  rejectCase: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/reject`, payload),

  approveToPartner: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/approve-to-partner`, payload),

  reassignPartner: (applicationId, payload = {}) =>
    apiClient.post(`/bm-reviews/application/${applicationId}/reassign-partner`, payload),

  approveCharge: (chargeId) =>
    apiClient.post(`/bm-reviews/approve-charge/${chargeId}`),
};
