import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("tt_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Normalize error.response.data.detail to always be a readable string so
// toast.error(...) never receives an array of Pydantic error objects.
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const d = err?.response?.data?.detail;
    if (d && typeof d !== "string") {
      if (Array.isArray(d)) {
        err.response.data.detail = d.map((e) => {
          if (typeof e === "string") return e;
          const loc = Array.isArray(e?.loc) ? e.loc.filter((x) => x !== "body").join(".") : "";
          const msg = e?.msg || "invalid value";
          return loc ? `${loc}: ${msg}` : msg;
        }).join("; ");
      } else {
        try { err.response.data.detail = JSON.stringify(d); } catch { err.response.data.detail = String(d); }
      }
    }
    return Promise.reject(err);
  }
);

export function formatApiError(err) {
  const d = err?.response?.data?.detail;
  if (!d) return err?.message || "Something went wrong.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((e) => e?.msg || JSON.stringify(e)).join(" ");
  return String(d);
}
