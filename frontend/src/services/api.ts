import axios from "axios";

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
export const apiOrigin = new URL(apiBaseUrl, window.location.origin).origin;

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  timeout: 10000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error)) {
      const requestError = new Error(
        error.response?.data?.error?.message ?? "Request failed",
      ) as Error & { status?: number };
      requestError.status = error.response?.status;
      return Promise.reject(requestError);
    }
    return Promise.reject(error);
  },
);
