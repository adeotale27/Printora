import axios from "axios";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

let tokenGetter = null;
export const setTokenGetter = (fn) => { tokenGetter = fn; };

export const api = axios.create({ baseURL: API, withCredentials: true });
api.interceptors.request.use(async (config) => {
  if (tokenGetter) {
    const t = await tokenGetter();
    if (t) config.headers.Authorization = `Bearer ${t}`;
  }
  return config;
});

let csrf = "";
export const setCsrf = (t) => { csrf = t || ""; };
export const adminApi = axios.create({ baseURL: `${API}/admin`, withCredentials: true });
adminApi.interceptors.request.use((config) => {
  if (csrf && config.method !== "get") config.headers["X-CSRF-Token"] = csrf;
  return config;
});
adminApi.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && !window.location.pathname.startsWith("/admin/login")) {
      window.location.assign("/admin/login");
    }
    return Promise.reject(err);
  },
);

export const errMsg = (e) => e?.response?.data?.detail && typeof e.response.data.detail === "string"
  ? e.response.data.detail
  : e?.message || "Something went wrong";

export const mediaUrl = (id, size = "large") => (id ? `${API}/media/${id}/${size}` : null);

export const toMinor = (v) => (v === "" || v === null || v === undefined ? null : Math.round(Number(v) * 100));
export const toMajor = (m) => (m === null || m === undefined ? "" : (m / 100).toString());
export const fmtBase = (minor, cur = "INR") =>
  minor == null ? "" : new Intl.NumberFormat("en-IN", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(minor / 100);
export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
