import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ShoppingCart,
  Menu,
  X,
  ExternalLink,
  UserRound,
  Palette,
  Paintbrush,
  CupSoda,
  User,
  ShoppingBag,
  Mail,
} from "lucide-react";
import LogoLight from "../../assets/logoartisleona.png";
import { useCart } from "hooks/useCart";
import { useAuth } from "hooks/useAuth";
import { useUserAvatar } from "hooks/useUserAvatar";
import { navLinks } from "data/artisHome";

type HeaderProps = {
  onOpenCart?: () => void;
};

export function Header({ onOpenCart }: HeaderProps) {
  const { count } = useCart();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { avatarSrc } = useUserAvatar(user);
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

  const handleGoMenu = () => {
    navigate("/menu");
    closeDrawer();
  };

  const handleOpenLogin = () => {
    navigate("/");
    closeDrawer();
  };

  const handleOpenProfile = () => {
    navigate("/");
    closeDrawer();
  };

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const getIcon = (label: string, external?: boolean) => {
    if (external) return <ShoppingBag size={16} />;
    const lower = label.toLowerCase();
    if (lower.includes("ilustr")) return <Palette size={16} />;
    if (lower.includes("mural")) return <Paintbrush size={16} />;
    if (lower.includes("cerám") || lower.includes("ceram")) return <CupSoda size={16} />;
    if (lower.includes("sobre")) return <User size={16} />;
    if (lower.includes("contacto")) return <Mail size={16} />;
    return <UserRound size={16} />;
  };

  const handleNavClick = (href: string, external?: boolean) => {
    if (external) {
      window.open(href, "_blank", "noreferrer");
    } else {
      navigate(href);
    }
    closeDrawer();
  };

  const userName = user?.displayName || user?.email || "Invitado";

  return (
    <header className={`app-navbar${drawerOpen ? " is-expanded" : ""}`}>
      <div className="app-navbar__bounds">
        <Link to="/" className="app-navbar__logo" aria-label="Ir al inicio">
          <img src={LogoLight} alt="ArtisLeona" />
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
                <img src="/apple-touch-icon.png" alt="" />
              </div>
              <div className="nav-user-card__body">
                <p className="nav-user-card__label">Portafolio y tienda</p>
                <p className="nav-user-card__title">{user ? `¡Hola, ${userName}!` : "Bienvenid@"}</p>
                <p className="nav-user-card__subtitle">
                  Arte, muralismo y tatuajes. Consultá o compra directo.
                </p>
              </div>
            </div>

            {user ? (
              <div className="nav-sheet__hero-actions">
                <button type="button" className="nav-sheet__cta" onClick={handleGoMenu}>
                  Ver tienda
                </button>
                <button type="button" className="nav-sheet__cta nav-sheet__cta--outline" onClick={handleOpenProfile}>
                  Mi cuenta
                </button>
              </div>
            ) : (
              <div className="nav-sheet__hero-guest">
                <div className="nav-user-card__guest-buttons">
                <button type="button" className="nav-sheet__cta" onClick={handleOpenLogin}>
                  Ingresar
                </button>
                  <button type="button" className="nav-sheet__cta nav-sheet__cta--outline" onClick={handleOpenLogin}>
                    Tienda
                  </button>
                </div>
              </div>
            )}
          </section>

          <nav className="nav-sheet__menu" aria-label="Secciones principales">
            <ul className="nav-sheet__menu-scroll">
              {navLinks.map((item) => (
                <li key={item.label} className="nav-sheet__menu-item">
                  <button
                    type="button"
                    onClick={() => handleNavClick(item.href, item.external)}
                    className="nav-sheet__item"
                  >
                    <span className="nav-sheet__item-icon">{getIcon(item.label, item.external)}</span>
                    <span>{item.label}</span>
                    {item.external && (
                      <span aria-hidden className="nav-sheet__item-icon nav-sheet__item-icon--trailing">
                        <ExternalLink size={14} />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
      </div>
    </div>
  </header>
  );
}
