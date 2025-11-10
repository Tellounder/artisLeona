import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShoppingCart, Menu, X, Home, TicketPercent, UserRound, ClipboardList, LogOut, HelpCircle, ChefHat } from "lucide-react";
import LogoLight from "../../assets/logo-pollos-tellos.svg";
import { useCart } from "hooks/useCart";
import { useAuth } from "hooks/useAuth";
import { isAdminEmail } from "config/admin";
import { useUserAvatar } from "hooks/useUserAvatar";

type HeaderProps = {
  onOpenCart?: () => void;
};

type DrawerStateKey = "openOrders" | "openDiscounts" | "openProfile" | "openLogin";

export function Header({ onOpenCart }: HeaderProps) {
  const { count } = useCart();
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { avatarSrc } = useUserAvatar(user);
  const isAdmin = useMemo(() => isAdminEmail(user?.email ?? null), [user?.email]);
  const cartTrigger = onOpenCart ? (
    <button type="button" className="app-navbar__icon" onClick={onOpenCart} aria-label="Abrir carrito">
      <ShoppingCart size={20} />
      {count > 0 && <span className="app-navbar__badge">{count}</span>}
    </button>
  ) : (
    <Link to="/checkout" className="app-navbar__icon" aria-label="Ir al checkout">
      <ShoppingCart size={20} />
      {count > 0 && <span className="app-navbar__badge">{count}</span>}
    </Link>
  );

  const closeDrawer = () => setDrawerOpen(false);

  const goHomeWithState = (stateKey?: DrawerStateKey) => {
    const state = stateKey ? { [stateKey]: true } : undefined;
    navigate("/", { state, replace: location.pathname === "/" });
    closeDrawer();
  };

  const handleGoMenu = () => {
    navigate("/menu");
    closeDrawer();
  };

  const handleOpenOrders = () => goHomeWithState("openOrders");
  const handleOpenDiscounts = () => goHomeWithState("openDiscounts");
  const handleOpenProfile = () => goHomeWithState("openProfile");
  const handleOpenLogin = () => goHomeWithState("openLogin");

  const handleStartAsGuest = () => {
    try {
      sessionStorage.setItem("pt_guest", "true");
      sessionStorage.setItem("pt_greet_shown", "true");
    } catch (error) {
      console.error("No se pudo preparar la sesión invitada", error);
    }
    navigate("/menu");
    closeDrawer();
  };

  const handleLogout = async () => {
    await logout();
    closeDrawer();
    navigate("/", { replace: true });
  };

  const handleHelp = () => {
    window.open("mailto:pollostellos.arg@gmail.com", "_blank");
  };

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const navItems = [
    { label: "Inicio", icon: <Home size={18} />, onClick: () => goHomeWithState(undefined) },
    { label: "Menú", icon: <ChefHat size={18} />, onClick: handleGoMenu },
  ];

  if (user) {
    navItems.push(
      { label: "Mis pedidos", icon: <ClipboardList size={18} />, onClick: handleOpenOrders },
      { label: "Descuentos", icon: <TicketPercent size={18} />, onClick: handleOpenDiscounts },
      { label: "Mi perfil", icon: <UserRound size={18} />, onClick: handleOpenProfile }
    );
    if (isAdmin) {
      navItems.push({
        label: "Panel admin",
        icon: <ChefHat size={18} />,
        onClick: () => {
          navigate("/admin/pedidos");
          closeDrawer();
        },
      });
    }
    navItems.push({ label: "Cerrar sesión", icon: <LogOut size={18} />, onClick: handleLogout });
  } else {
    navItems.push({ label: "Ayuda", icon: <HelpCircle size={18} />, onClick: handleHelp });
  }

  const userName = user?.displayName || user?.email || "Invitado";

  return (
    <header className={`app-navbar${drawerOpen ? " is-expanded" : ""}`}>
      <div className="app-navbar__bounds">
        <Link to="/" className="app-navbar__logo" aria-label="Ir al inicio">
          <img src={LogoLight} alt="Pollos Tello's" />
        </Link>
        <div className="app-navbar__actions">
          <button
            type="button"
            className="app-navbar__icon"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label="Abrir menú principal"
            aria-expanded={drawerOpen}
            aria-controls="nav-sheet"
          >
            {drawerOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          {cartTrigger}
        </div>
      </div>

      <div id="nav-sheet" className={`nav-sheet${drawerOpen ? " is-open" : ""}`}>
        <div className="nav-sheet__inner" role="region" aria-label="Menú principal">
          <section className="nav-sheet__hero">
            <div className="nav-user-card">
              <div className="nav-user-card__avatar" aria-hidden>
                {avatarSrc ? (
                  <img src={avatarSrc} alt="" />
                ) : (
                  <UserRound size={28} />
                )}
              </div>
              <div className="nav-user-card__body">
                <p className="nav-user-card__label">Progreso y sorpresas</p>
                <p className="nav-user-card__title">{user ? `¡Hola, ${userName}!` : "Bienvenido"}</p>
                <p className="nav-user-card__subtitle">
                  {user ? "Seguimos tu orden en tiempo real." : "Ingresá o seguí como invitado para ver tus pedidos."}
                </p>
              </div>
            </div>

            {user ? (
              <div className="nav-sheet__hero-actions">
                <button type="button" className="nav-sheet__cta" onClick={handleGoMenu}>
                  Ir al menú
                </button>
                <button type="button" className="nav-sheet__cta nav-sheet__cta--outline" onClick={handleOpenProfile}>
                  Mi perfil
                </button>
              </div>
            ) : (
              <div className="nav-sheet__hero-guest">
                <div className="nav-user-card__guest-buttons">
                  <button type="button" className="nav-sheet__cta" onClick={handleOpenLogin}>
                    Ingresá
                  </button>
                  <button type="button" className="nav-sheet__cta nav-sheet__cta--outline" onClick={handleOpenLogin}>
                    Creá tu cuenta
                  </button>
                </div>
              </div>
            )}
          </section>

        <nav className="nav-sheet__menu" aria-label="Secciones principales">
          <ul>
            {navItems.map((item) => (
              <li key={item.label}>
                <button type="button" onClick={item.onClick} className="nav-sheet__item">
                  <span className="nav-sheet__item-icon">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
            {!user && (
              <li>
                <button type="button" onClick={handleStartAsGuest} className="nav-sheet__item nav-sheet__item--link">
                  <span className="nav-sheet__item-icon">•</span>
                  <span>Continuar como invitado</span>
                </button>
              </li>
            )}
          </ul>
        </nav>
      </div>
    </div>
  </header>
  );
}
