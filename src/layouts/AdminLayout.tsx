import { Outlet, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "hooks/useAuth";
import { useEffect, useMemo, useState } from "react";
import { ADMIN_EMAIL } from "config/admin";

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isAdmin = useMemo(() => user?.email?.toLowerCase() === ADMIN_EMAIL, [user?.email]);

  const [timestamp, setTimestamp] = useState(() =>
    new Date().toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" })
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimestamp(new Date().toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" }));
    }, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const sectionTitle = (() => {
    if (location.pathname.startsWith("/admin/pedidos")) return "Gestión de pedidos";
    if (location.pathname.startsWith("/admin/clientes")) return "Clientes";
    if (location.pathname.startsWith("/admin/descuentos")) return "Descuentos";
    if (location.pathname.startsWith("/admin/operaciones")) return "Operaciones";
    return "Panel general";
  })();

  return (
    <div className="admin-shell">
      <div className="admin-shell__content">
        <header className="admin-shell__topbar">
          <div className="admin-shell__topbar-info">
            <p className="admin-shell__topbar-label">Modo administrador</p>
            <h2 className="admin-shell__topbar-title">{sectionTitle}</h2>
          </div>
          <div className="admin-shell__topbar-user">
            <div>
              <strong>{user?.displayName ?? user?.email ?? "Admin"}</strong>
              <span>{timestamp}</span>
            </div>
            <button type="button" className="btn-ghost" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        </header>
        <main className="admin-shell__main" role="main" aria-live="polite">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
