// Every call the public website makes (visitors, customers and business owners).
import { api } from "../services/adminApi";

const get = (url, params) => api.get(url, { params }).then((r) => r.data);
const post = (url, body) => api.post(url, body).then((r) => r.data);
const put = (url, body) => api.put(url, body).then((r) => r.data);

export const getConfig = () => get("/public/config");
export const getHome = () => get("/public/home");
export const getCategories = () => get("/public/categories");
export const getSuggestions = (q) => get("/public/suggest", { q });
export const searchBusinesses = (params) => get("/public/search", params);
export const getBusiness = (slug) => get(`/public/businesses/${slug}`);
export const trackView = (slug) => api.post(`/public/businesses/${slug}/events`, { type: "view" }).catch(() => {});
export const getContact = (slug, channel) => post(`/public/businesses/${slug}/contact`, { channel });
export const sendEnquiry = (slug, body) => post(`/public/businesses/${slug}/enquiries`, body);
export const getReviews = (slug, page = 1) => get(`/public/businesses/${slug}/reviews`, { page });
export const getSimilar = (slug) => get(`/public/businesses/${slug}/similar`);

export const registerRequest = (body) => post("/auth/register", body);
export const postReview = (slug, body) => post(`/customer/businesses/${slug}/reviews`, body);
export const getWishlist = () => get("/customer/wishlist");
export const saveBusiness = (id) => put(`/customer/wishlist/${id}`);
export const unsaveBusiness = (id) => api.delete(`/customer/wishlist/${id}`).then((r) => r.data);
export const getMyEnquiries = () => get("/customer/enquiries");
export const getMyReviews = () => get("/customer/reviews");
export const updateProfile = (body) => put("/customer/profile", body);

export const owner = {
  summary: () => get("/owner/summary"),
  list: () => get("/owner/businesses"),
  create: (formData) => post("/owner/businesses", formData),
  get: (id) => get(`/owner/businesses/${id}`),
  update: (id, body) => put(`/owner/businesses/${id}`, body),
  setHours: (id, body) => put(`/owner/businesses/${id}/hours`, body),
  setServices: (id, services) => put(`/owner/businesses/${id}/services`, { services }),
  addPhotos: (id, fd) => post(`/owner/businesses/${id}/photos`, fd),
  removePhoto: (id, url) => api.delete(`/owner/businesses/${id}/photos`, { data: { url } }).then((r) => r.data),
  setLogo: (id, fd) => post(`/owner/businesses/${id}/logo`, fd),
  resubmit: (id, fd) => post(`/owner/businesses/${id}/documents`, fd),
  leads: (params) => get("/owner/leads", params),
  setLead: (id, status) => api.patch(`/owner/leads/${id}`, { status }).then((r) => r.data),
  reviews: (params) => get("/owner/reviews", params),
  reply: (id, text) => post(`/owner/reviews/${id}/reply`, { text }),
  analytics: (params) => get("/owner/analytics", params),
};

export const errText = (e, fallback = "Something went wrong. Please try again.") =>
  e?.response?.data?.message || (e?.response ? fallback : "Could not reach the server. Check your internet and try again.");
