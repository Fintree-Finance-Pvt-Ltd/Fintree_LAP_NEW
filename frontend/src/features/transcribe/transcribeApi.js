import { apiClient } from "../../services/apiClient.js";

export const transcribeApi = {
  transcribeAudio: (formData) =>
    apiClient.post("/transcribe", formData, {
      timeout: 120000,
    }),

  formatText: (payload) =>
    apiClient.post("/transcribe/format", payload, {
      timeout: 60000,
    }),

  emailSummary: (payload) =>
    apiClient.post("/transcribe/email-summary", payload, {
      timeout: 30000,
    }),
};
