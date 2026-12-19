import { apiClient } from "../../services/apiClient.js";

export const authApi = {
  login: (payload) => apiClient.post("/auth/login", payload),

  requestUnlock: (payload) =>
    apiClient.post("/auth/unlock-request", payload, { skipToast: true }),

  sendForgotPasswordOtp: (payload) =>
    apiClient.post("/auth/forgot-password/send-otp", payload),

  resetPasswordWithOtp: (payload) =>
    apiClient.post("/auth/forgot-password/reset", payload),

  changePassword: (payload) =>
    apiClient.post("/auth/change-password", payload),

  logout: () =>
    apiClient.post(
      "/auth/logout",
      {},
      {
        skipAuthRefresh: true,
      },
    ),

  profile: () => apiClient.get("/auth/profile"),

  uploadSelfie: (formData) =>
    apiClient.post("/users/me/selfie", formData),
};
