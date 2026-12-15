import { apiClient } from "../../services/apiClient.js";

export const productsApi = {
  getProducts: (params = {}, config = {}) =>
    apiClient.get("/products", { ...config, params }),

  getMyProducts: (config = {}) =>
    apiClient.get("/products/my", config),

  getProduct: (id) =>
    apiClient.get(`/products/${id}`),

  createProduct: (payload) =>
    apiClient.post("/products", payload),

  updateProduct: (id, payload) =>
    apiClient.patch(`/products/${id}`, payload),

  toggleProductStatus: (id, isActive) =>
    apiClient.patch(`/products/${id}/status`, { isActive }),
};

export default productsApi;
