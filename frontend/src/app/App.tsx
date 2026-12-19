import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { LoginPage, RegisterPage } from "../pages/AuthPages";
import DevicesPage from "../pages/DevicesPage";
import OverviewPage from "../pages/OverviewPage";
import DeviceDetailPage from "../pages/DeviceDetailPage";
import {
  AutomationsPage,
  DashboardsPage,
  HistoryPage,
  SettingsPage,
} from "../pages/SimplePages";
import { AuthProvider, useAuth } from "./AuthContext";
import { RealtimeProvider } from "./RealtimeContext";

function ProtectedRoutes() {
  const { user, loading, error, refresh } = useAuth();
  const location = useLocation();
  if (loading) return <main className="loading-screen">Memeriksa sesi...</main>;
  if (error) {
    return (
      <main className="loading-screen" role="alert">
        <p>Gagal menghubungi API: {error}</p>
        <button
          className="button button--primary"
          onClick={() => void refresh()}
        >
          Coba lagi
        </button>
      </main>
    );
  }
  if (!user)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <RealtimeProvider enabled={Boolean(user)}>
      <Outlet />
    </RealtimeProvider>
  );
}

function AppRoutes() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<ProtectedRoutes />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/devices/:deviceId" element={<DeviceDetailPage />} />
              <Route path="/dashboards" element={<DashboardsPage />} />
              <Route path="/automations" element={<AutomationsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default function App() {
  return <AppRoutes />;
}
