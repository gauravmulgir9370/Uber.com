import axios from "axios";

// "/api" is forwarded to the Express server by Vite in development, and served by Express itself in production.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says the session is no longer valid (expired token, or the admin was blocked / demoted), log out.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const isLoginCall = String(error.config?.url || "").includes("/auth/login");
    const accessRevoked = status === 403 && error.response?.data?.code === "NOT_ADMIN";
    if (!isLoginCall && (status === 401 || accessRevoked)) {
      localStorage.removeItem("token");
      if (window.location.pathname !== "/login") window.location.assign("/login");
    }
    return Promise.reject(error);
  }
);

// Verification documents are private: they are fetched with the admin's token and opened in a new tab.
export const openPrivateDocument = async (url) => {
  const tab = window.open("about:blank", "_blank");
  try {
    const res = await api.get(url.replace(/^\/api/, ""), { responseType: "blob" });
    const href = URL.createObjectURL(res.data);
    if (tab) tab.location.href = href; else window.open(href, "_blank");
    setTimeout(() => URL.revokeObjectURL(href), 120000);
  } catch (e) { if (tab) tab.close(); throw e; }
};

// ---- Login (used by the temporary /api/auth routes) ----
export const loginRequest = (email, password) => api.post("/auth/login", { email, password }).then((r) => r.data);
export const fetchMe = () => api.get("/auth/me").then((r) => r.data);

// ---- Module 25: Dashboard ----
export const fetchDashboard = (range = 30) => api.get("/admin/dashboard", { params: { range } }).then((r) => r.data);

// ---- Module 26: User Management ----
export const fetchUsers = (params) => api.get("/admin/users", { params }).then((r) => r.data);
export const fetchUser = (id) => api.get(`/admin/users/${id}`).then((r) => r.data);
export const updateUser = (id, body) => api.put(`/admin/users/${id}`, body).then((r) => r.data);
export const setUserBlocked = (id, block, reason = "") =>
  api.patch(`/admin/users/${id}/block`, { block, reason }).then((r) => r.data);

// ---- Module 27: Business Management ----
export const fetchBusinesses = (params) => api.get("/admin/businesses", { params }).then((r) => r.data);
export const fetchBusinessFilters = () => api.get("/admin/businesses/filters").then((r) => r.data);
export const updateBusiness = (id, body) => api.put(`/admin/businesses/${id}`, body).then((r) => r.data);
export const deleteBusiness = (id) => api.delete(`/admin/businesses/${id}`).then((r) => r.data);

// ---- Module 28: Category Management ----
export const fetchCategories = () => api.get("/admin/categories").then((r) => r.data);
export const createCategory = (body) => api.post("/admin/categories", body).then((r) => r.data);
export const updateCategory = (id, body) => api.put(`/admin/categories/${id}`, body).then((r) => r.data);
export const deleteCategory = (id) => api.delete(`/admin/categories/${id}`).then((r) => r.data);

// ---- Module 29: Listing Approval ----
export const fetchListings = (params) => api.get("/admin/listings", { params }).then((r) => r.data);
export const fetchListing = (id) => api.get(`/admin/listings/${id}`).then((r) => r.data);
export const changeListingStatus = (id, action, reason = "") =>
  api.patch(`/admin/listings/${id}/status`, { action, reason }).then((r) => r.data);

// ---- Module 30: Review Management ----
export const fetchReviews = (params) => api.get("/admin/reviews", { params }).then((r) => r.data);
export const moderateReview = (id, action, reason = "") =>
  api.patch(`/admin/reviews/${id}/moderate`, { action, reason }).then((r) => r.data);

// ---- Module 31: Enquiry Management ----
export const fetchEnquiries = (params) => api.get("/admin/enquiries", { params }).then((r) => r.data);
export const setEnquirySpam = (id, isSpam) =>
  api.patch(`/admin/enquiries/${id}/spam`, { isSpam }).then((r) => r.data);

// ---- Module 32: Advertisement Management ----
// Uploaded banners are served by the backend, e.g. http://localhost:5000/uploads/ads/abc.jpg
export const assetUrl = (p) => (!p ? "" : /^https?:/.test(p) ? p : api.defaults.baseURL.replace(/\/api\/?$/, "") + p);

export const fetchAds = (params) => api.get("/admin/ads", { params }).then((r) => r.data);
export const createAd = (formData) => api.post("/admin/ads", formData).then((r) => r.data);
export const updateAd = (id, formData) => api.put(`/admin/ads/${id}`, formData).then((r) => r.data);
export const setAdActive = (id, isActive) => api.patch(`/admin/ads/${id}/active`, { isActive }).then((r) => r.data);
export const deleteAd = (id) => api.delete(`/admin/ads/${id}`).then((r) => r.data);

// ---- Module 33: Subscription Management ----
export const fetchPlans = () => api.get("/admin/subscriptions/plans").then((r) => r.data);
export const createPlan = (body) => api.post("/admin/subscriptions/plans", body).then((r) => r.data);
export const updatePlan = (id, body) => api.put(`/admin/subscriptions/plans/${id}`, body).then((r) => r.data);
export const setPlanActive = (id, isActive) => api.patch(`/admin/subscriptions/plans/${id}/active`, { isActive }).then((r) => r.data);
export const deletePlan = (id) => api.delete(`/admin/subscriptions/plans/${id}`).then((r) => r.data);

export const fetchSubscriptions = (params) => api.get("/admin/subscriptions", { params }).then((r) => r.data);
export const searchBusinessesForPlan = (q) => api.get("/admin/subscriptions/business-search", { params: { q } }).then((r) => r.data);
export const createSubscription = (body) => api.post("/admin/subscriptions", body).then((r) => r.data);
export const cancelSubscription = (id, reason) => api.patch(`/admin/subscriptions/${id}/cancel`, { reason }).then((r) => r.data);

// ---- Module 34: Reports & Analytics ----
export const fetchReport = (type, params) => api.get(`/admin/reports/${type}`, { params }).then((r) => r.data);
// CSV needs the login token, so it is fetched as a file (blob) instead of a plain link
export const downloadReport = (type, params) =>
  api.get("/admin/reports/export", { params: { type, ...params }, responseType: "blob" }).then((r) => r.data);

// ---- KPI strips for every module (and the sidebar counters) ----
export const fetchInsights = (key) => api.get(`/admin/insights/${key}`).then((r) => r.data);
