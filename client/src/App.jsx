import { lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate, Link } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminLayout from "./components/AdminLayout";
import Login from "./pages/Login";

// Each admin page is loaded only when it is opened, so the first screen loads fast.
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));             // Module 25
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));             // Module 26
const BusinessManagement = lazy(() => import("./pages/admin/BusinessManagement"));     // Module 27
const CategoryManagement = lazy(() => import("./pages/admin/CategoryManagement"));     // Module 28
const ListingApproval = lazy(() => import("./pages/admin/ListingApproval"));           // Module 29
const ReviewManagement = lazy(() => import("./pages/admin/ReviewManagement"));         // Module 30
const EnquiryManagement = lazy(() => import("./pages/admin/EnquiryManagement"));       // Module 31
const AdvertisementManagement = lazy(() => import("./pages/admin/AdvertisementManagement")); // Module 32
const SubscriptionManagement = lazy(() => import("./pages/admin/SubscriptionManagement"));   // Module 33
const ReportsAnalytics = lazy(() => import("./pages/admin/ReportsAnalytics"));         // Module 34

function NotFound() {
  return (
    <div className="guard-state">
      <h1>Page not found</h1>
      <p><Link to="/admin/dashboard">Go to the dashboard</Link></p>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/admin" element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="businesses" element={<BusinessManagement />} />
            <Route path="categories" element={<CategoryManagement />} />
            <Route path="listings" element={<ListingApproval />} />
            <Route path="reviews" element={<ReviewManagement />} />
            <Route path="enquiries" element={<EnquiryManagement />} />
            <Route path="ads" element={<AdvertisementManagement />} />
            <Route path="subscriptions" element={<SubscriptionManagement />} />
            <Route path="reports" element={<ReportsAnalytics />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
