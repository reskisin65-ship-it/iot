import {
  Activity,
  Boxes,
  CircleGauge,
  LayoutDashboard,
  Library,
  Menu,
  Settings,
  Workflow,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { apiOrigin } from "../../services/api";
import { useRealtime } from "../../app/RealtimeContext";

const navigation = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/devices", label: "My Devices", icon: Boxes },
  { to: "/dashboards", label: "Dashboards", icon: CircleGauge },
  { to: "/automations", label: "Automations", icon: Workflow },
  { to: "/history", label: "History", icon: Activity },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children?: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [serviceStatus, setServiceStatus] = useState("checking");
  const [logoutError, setLogoutError] = useState("");
  const { user, logout } = useAuth();
  const { connected } = useRealtime();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const check = () =>
      fetch(`${apiOrigin}/ready`)
        .then(async (response) => {
          const body = await response.json();
          if (active) setServiceStatus(body.data.status);
        })
        .catch(() => {
          if (active) setServiceStatus("unavailable");
        });
    void check();
    const timer = window.setInterval(() => void check(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function onLogout() {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : "Gagal mengakhiri sesi.",
      );
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${drawerOpen ? "sidebar--open" : ""}`}>
        <div className="brand">
          <div className="brand__mark">
            <Library size={20} />
          </div>
          <span>IoT Control</span>
          <button
            className="icon-button sidebar__close"
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `nav-item ${isActive ? "nav-item--active" : ""}`
              }
              onClick={() => setDrawerOpen(false)}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button
            className="profile"
            type="button"
            aria-label="Sign out"
            onClick={() => void onLogout()}
          >
            <span className="avatar">
              {user?.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="profile__copy">
              <strong>{user?.name}</strong>
              <small>{user?.email}</small>
            </span>
            <span className="logout-label">Keluar</span>
          </button>
        </div>
      </aside>

      {drawerOpen && (
        <button
          className="drawer-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-button menu-button"
            type="button"
            aria-label="Open menu"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <strong>/ Control Center</strong>
          </div>
          <div className="topbar__actions">
            <span className="connection-status">
              <span
                className={`status-dot ${connected ? "status-dot--online" : "status-dot--offline"}`}
              />
              {connected
                ? "Realtime terhubung"
                : serviceStatus === "checking"
                  ? "Memeriksa layanan..."
                  : serviceStatus === "ready"
                    ? "Realtime terputus"
                    : "Layanan terganggu"}
            </span>
          </div>
        </header>

        <main className="content">{children ?? <Outlet />}</main>
        {logoutError && (
          <div className="error-banner" role="alert">
            {logoutError}
          </div>
        )}
      </div>
    </div>
  );
}
