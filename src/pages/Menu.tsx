import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "hooks/useCart";
import { useAuth } from "hooks/useAuth";
import { useCustomerSummary } from "hooks/useCustomerSummary";
import { api, type ApiMenuCategory, type ApiMenuItem } from "utils/api";
import { COMBOS, INDIVIDUALES, EXTRAS, type Combo, type Extra, type Audience } from "utils/constants";
import { ComboCard } from "components/products/ComboCard";
import { ExtrasList } from "components/products/ExtrasList";
import { OverlayPortal } from "components/common/OverlayPortal";
import { Skeleton } from "components/ui/Skeleton";
import Avatar1 from "../assets/avatar/av1.svg";
import Avatar2 from "../assets/avatar/av2.svg";
import Avatar3 from "../assets/avatar/av3.svg";
import Avatar4 from "../assets/avatar/av4.svg";
import Avatar5 from "../assets/avatar/av5.svg";
import Avatar6 from "../assets/avatar/av6.svg";
import Avatar7 from "../assets/avatar/avt1.png";
import Avatar8 from "../assets/avatar/avt2.png";
import Avatar9 from "../assets/avatar/avt3.png";
import Avatar10 from "../assets/avatar/avt4.png";
import Avatar11 from "../assets/avatar/avt5.png";

const AVATARS = [
  Avatar1, Avatar2, Avatar3, Avatar4, Avatar5, Avatar6,
  Avatar7, Avatar8, Avatar9, Avatar10, Avatar11,
];

type MenuSection = "combos" | "individuales" | "extras";

type MenuCatalog = {
  combos: Combo[];
  individuales: Combo[];
  extras: Extra[];
};

const DEFAULT_CATALOG: MenuCatalog = {
  combos: COMBOS,
  individuales: INDIVIDUALES,
  extras: EXTRAS,
};

const parsePrice = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined) {
    return 0;
  }
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
};

const parseOptionalPrice = (value: number | string | null | undefined): number | undefined => {
  if (value === null || value === undefined) {
    return undefined;
  }
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
};

const resolveCategoryKind = (category: ApiMenuCategory | null | undefined): "combos" | "individuales" | "extras" | "generic" => {
  const slug = (category?.slug ?? "").toLowerCase();
  const name = (category?.name ?? "").toLowerCase();

  if (slug.includes("extra") || slug.includes("topping") || name.includes("extra") || name.includes("topping")) {
    return "extras";
  }

  if (slug.includes("individual") || name.includes("individual") || slug.includes("plato") || name.includes("plato")) {
    return "individuales";
  }

  if (slug.includes("combo") || name.includes("combo") || slug.includes("promo") || name.includes("promo")) {
    return "combos";
  }

  return "generic";
};

const mapMenuItemToCombo = (item: ApiMenuItem): Combo => {
  const basePrice = parsePrice(item.basePrice);
  const options = item.options ?? [];
  const sideOptions = options.map((option) => option.label).filter((label) => label.trim().length > 0);

  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    description: item.description ?? undefined,
    price: basePrice,
    basePrice,
    originalPrice: parseOptionalPrice(item.originalPrice),
    hasSide: item.requiresSide || sideOptions.length > 0,
    sideOptions: sideOptions.length ? sideOptions : undefined,
    image: item.imageUrl ?? undefined,
    badgeLabel: item.badgeLabel ?? undefined,
    highlight: item.highlight,
    isLocked: item.isLocked,
    isShareable: item.isShareable,
    sortOrder: item.sortOrder ?? undefined,
    audience: extractAudience(item),
  };
};

const mapMenuItemToExtra = (item: ApiMenuItem): Extra => ({
  id: item.id,
  slug: item.slug,
  label: item.name,
  price: parsePrice(item.basePrice),
  image: item.imageUrl ?? undefined,
  sortOrder: item.sortOrder ?? undefined,
  audience: extractAudience(item),
});

const resolveItemSection = (item: ApiMenuItem, category: ApiMenuCategory | null | undefined): MenuSection => {
  const rawMetadata = (item.metadata ?? {}) as Record<string, unknown>;
  const metadataSection =
    typeof rawMetadata["section"] === "string" ? (rawMetadata["section"] as string).toLowerCase() : null;

  if (metadataSection === "extras" || metadataSection === "toppings") {
    return "extras";
  }
  if (metadataSection === "individuales") {
    return "individuales";
  }
  if (metadataSection === "combos") {
    return "combos";
  }

  const kind = resolveCategoryKind(category);
  if (kind === "extras") {
    return "extras";
  }
  if (kind === "individuales") {
    return "individuales";
  }
  return "combos";
};

const adaptCatalog = (categories: ApiMenuCategory[]): MenuCatalog => {
  const next: MenuCatalog = {
    combos: [],
    individuales: [],
    extras: [],
  };

  categories.forEach((category) => {
    const items = category.items ?? [];

    items.forEach((item) => {
      const section = resolveItemSection(item, category);
      if (section === "extras") {
        next.extras.push(mapMenuItemToExtra(item));
        return;
      }

      if (section === "individuales") {
        next.individuales.push(mapMenuItemToCombo(item));
        return;
      }

      next.combos.push(mapMenuItemToCombo(item));
    });
  });

  const bySortOrder = (a: { sortOrder?: number }, b: { sortOrder?: number }) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);

  next.combos.sort(bySortOrder);
  next.individuales.sort(bySortOrder);
  next.extras.sort(bySortOrder);

  return next;
};

const extractAudience = (item: ApiMenuItem): Audience => {
  const rawMetadata = (item.metadata ?? {}) as Record<string, unknown>;
  const metadataAudience = typeof rawMetadata["audience"] === "string" ? (rawMetadata["audience"] as string) : null;

  if (item.isLocked) {
    return "registered";
  }

  if (metadataAudience === "guest") {
    return "guest";
  }

  return "all";
};

const mergeWithFallback = <T extends { slug: string }>(primary: T[], fallback: T[]): T[] => {
  const seen = new Set(primary.map((item) => item.slug));
  const merged = [...primary];
  fallback.forEach((item) => {
    if (!seen.has(item.slug)) {
      merged.push(item);
    }
  });
  return merged;
};

const sortByOrder = <T extends { sortOrder?: number }>(items: T[]): T[] =>
  [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

const filterByAudience = <T extends { audience?: Audience }>(items: T[], isGuest: boolean): T[] =>
  items.filter((item) => {
    const audience = item.audience ?? "all";
    if (audience === "registered" && isGuest) return false;
    if (audience === "guest" && !isGuest) return false;
    return true;
  });

type LockedComboModalProps = {
  open: boolean;
  onClose: () => void;
  onLogin: () => void;
};

const LockedComboModal: React.FC<LockedComboModalProps> = ({ open, onClose, onLogin }) => {
  if (!open) return null;
  return (
    <OverlayPortal>
      <div className="bonus-overlay">
        <div className="bonus-overlay__content bonus-modal">
          <div className="bonus-modal__confetti">🔒</div>
          <p className="bonus-overlay__eyebrow small">Combo especial</p>
          <h3>Registrate para desbloquearlo</h3>
          <p className="small">
            El Combo 2 es parte de los beneficios para usuarios registrados. Iniciá sesión o creá tu cuenta y obtené el precio especial.
          </p>
          <div className="cta-row">
            <button className="btn-ghost" onClick={onClose}>Más tarde</button>
            <button className="btn-primary" onClick={onLogin}>Iniciar sesión</button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
};

const UserSection = () => {
  const { user, logout, login, backendUserId } = useAuth();
  const summary = useCustomerSummary(backendUserId, user?.uid ?? null);
  const [messageIndex, setMessageIndex] = useState(0);
  const [avatarIndex, setAvatarIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!user) {
      setAvatarIndex(null);
      return;
    }
    const pickRandom = () => Math.floor(Math.random() * AVATARS.length);
    const sessionKey = `pt-avatar-${user.uid || user.email || "guest"}`;
    try {
      const stored = window.sessionStorage.getItem(sessionKey);
      const storedIndex = stored !== null ? Number(stored) : Number.NaN;
      if (Number.isInteger(storedIndex) && storedIndex >= 0 && storedIndex < AVATARS.length) {
        setAvatarIndex(storedIndex);
        return;
      }
      const newIndex = pickRandom();
      window.sessionStorage.setItem(sessionKey, String(newIndex));
      setAvatarIndex(newIndex);
    } catch (err) {
      setAvatarIndex((prev) => (prev !== null ? prev : pickRandom()));
    }
  }, [user?.uid, user?.email]);

  const avatarSrc = avatarIndex !== null ? AVATARS[avatarIndex] : null;

  const messages = useMemo(() => {
    if (!user) {
      return [
        { title: "Seguimos tu pedido acá.", body: "Te abrimos WhatsApp con tu orden lista. Enviála y volvé para revisar el estado y reordenar al toque." },
        { title: "Guardá tus datos y progreso.", body: "Registrate para no completar tus datos de nuevo y ver el avance de tus pedidos confirmados.", ctaLabel: "Registrate", onCta: login },
        { title: "Estamos atentos al mensaje.", body: "Si ya enviaste tu pedido, dejá la app abierta: te avisamos acá adentro cuando lo procesemos." },
      ];
    }
    const lastOrderLabel = summary.lastPurchase?.items?.[0]?.label ?? null;
    const hasPendingBonus = summary.pendingBonus;
    return [
      { title: "Seguimos tu orden en tiempo real.", body: "Si ya la enviaste, mantené la app abierta: te avisamos cuando la confirmemos." },
      { title: lastOrderLabel ? `¿Repetimos ${lastOrderLabel}?` : "Tu combo favorito listo en un toque.", body: lastOrderLabel ? "Sólo necesitás confirmar. Guardamos tus elecciones para que vuelvas rápido." : "Tu información quedó guardada. Cada confirmación hace tu próximo pedido más simple." },
      { title: "Progreso y sorpresas.", body: hasPendingBonus ? "Tenemos una sorpresa esperándote en el checkout. Revisala cuando quieras." : "Cada pedido confirmado suma puntos. Te avisamos acá cuando haya una sorpresa para vos." },
    ];
  }, [login, summary.lastPurchase, summary.pendingBonus, user]);

  useEffect(() => {
    setMessageIndex(0);
    if (messages.length <= 1) return;
    const timer = setInterval(() => setMessageIndex((prev) => (prev + 1) % messages.length), 6000);
    return () => clearInterval(timer);
  }, [messages]);

  const currentMessage = messages[messageIndex] ?? messages[0];

  return (
    <section className={`card menu-hero ${user ? "menu-hero--user" : "menu-hero--guest"}`}>
      <div className="menu-hero__profile">
        {avatarSrc && user && (
          <div
            className="menu-hero__avatar"
            style={{ backgroundImage: `url(${avatarSrc})`, backgroundSize: "cover", backgroundPosition: "center" }}
            aria-hidden
          />
        )}
        <header className="menu-hero__header">
          <span className="menu-hero__eyebrow">{user ? "Progreso y sorpresas" : "Primer pedido en segundos"}</span>
          <h2 className="menu-hero__title">{user ? `¡Hola, ${user.displayName || "crack"}!` : "Armá tu pedido"}</h2>
        </header>
      </div>
      <div className="menu-hero__ticker">
        <strong className="menu-hero__message-title">{currentMessage.title}</strong>
        <span className="menu-hero__message-body">{currentMessage.body}</span>
        {currentMessage.ctaLabel && currentMessage.onCta && (
          <button className="btn-soft btn-sm menu-hero__message-cta" onClick={currentMessage.onCta}>
            {currentMessage.ctaLabel}
          </button>
        )}
      </div>
      {user && <button className="btn-ghost btn-sm menu-hero__logout" onClick={logout}>Cerrar sesión</button>}
      {!user && (
        <div className="menu-hero__actions">
          <button className="btn-primary" onClick={login}>Iniciar sesión con Google</button>
        </div>
      )}
    </section>
  );
};

export function Menu() {
  const navigate = useNavigate();
  const { items } = useCart();
  const { user, login } = useAuth();
  const canCheckout = items.length > 0;
  const isGuest = !user;
  const [lockedComboModalOpen, setLockedComboModalOpen] = useState(false);
  const [catalog, setCatalog] = useState<MenuCatalog>(DEFAULT_CATALOG);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogBootstrapped, setCatalogBootstrapped] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadCatalog = async () => {
      try {
        setCatalogLoading(true);
        const categories = await api.menu.getPublicMenu();
        if (cancelled) {
          return;
        }
        setCatalog(adaptCatalog(categories));
      } catch (error) {
        if (!cancelled) {
          console.warn("Fallo al obtener el menú desde el backend:", error);
          setCatalog(DEFAULT_CATALOG);
        }
      } finally {
        if (!cancelled) {
          setCatalogLoading(false);
          setCatalogBootstrapped(true);
        }
      }
    };

    loadCatalog();

    return () => {
      cancelled = true;
    };
  }, []);

  const loading = !catalogBootstrapped && catalogLoading;

  const combos = useMemo(() => {
    const merged = mergeWithFallback(catalog.combos, COMBOS);
    return sortByOrder(filterByAudience(merged, isGuest));
  }, [catalog.combos, isGuest]);

  const individuales = useMemo(() => {
    const merged = mergeWithFallback(catalog.individuales, INDIVIDUALES);
    return sortByOrder(filterByAudience(merged, isGuest));
  }, [catalog.individuales, isGuest]);

  const extras = useMemo(() => {
    const merged = mergeWithFallback(catalog.extras, EXTRAS);
    return sortByOrder(filterByAudience(merged, isGuest));
  }, [catalog.extras, isGuest]);

  const handleLockedComboClick = () => setLockedComboModalOpen(true);

  const renderCombo = (combo: Combo) => {
    const displayPrice = combo.basePrice ?? combo.price;
    const originalPrice = combo.originalPrice ?? undefined;
    const priceForCart = combo.price ?? displayPrice;
    const locked = Boolean(combo.isLocked) && isGuest;

    return (
      <div className="menu-combos__slide" key={combo.id} role="listitem">
        <ComboCard
          combo={{ ...combo, price: priceForCart }}
          displayPrice={displayPrice}
          originalPrice={originalPrice}
          locked={locked}
          onLockedClick={locked ? handleLockedComboClick : undefined}
        />
      </div>
    );
  };

  return (
    <div className="menu-shell">
      <UserSection />

      <section className="menu-section" aria-label="Combos disponibles">
        <header className="menu-section__header">
          <div>
            <span className="menu-section__eyebrow">Clásicos de la casa</span>
            <h2 className="menu-section__title">Elegí tu combo</h2>
          </div>
          <p className="menu-section__hint">Deslizá para ver todas las opciones</p>
        </header>
        {loading ? <Skeleton /> : (
          <div className="menu-section__slider menu-combos__slider" role="list">
            {combos.map(renderCombo)}
          </div>
        )}
      </section>

      <section className="menu-section" aria-label="Individuales disponibles">
        <header className="menu-section__header">
          <div>
            <span className="menu-section__eyebrow">Para completar tu mesa</span>
            <h2 className="menu-section__title">Individuales</h2>
          </div>
          <p className="menu-section__hint">Deslizá para ver todas las opciones</p>
        </header>
        {loading ? <Skeleton /> : (
          <div className="menu-section__slider menu-combos__slider" role="list">
            {individuales.map(renderCombo)}
          </div>
        )}
      </section>

      {extras.length > 0 && (
        <ExtrasList extras={extras} loading={loading} />
      )}

      <section className="card menu-nav">
        <div className="menu-nav__body">
          <h3 className="menu-nav__title">¿Listo para confirmar?</h3>
          <p className="menu-nav__copy">Podés revisar el carrito antes de continuar al checkout.</p>
        </div>
        <div className="menu-nav__actions">
          <button className="btn-ghost" onClick={() => navigate("/")}>Atrás</button>
          <button className="btn-primary" onClick={() => navigate("/checkout")} disabled={!canCheckout}>
            Ir al checkout
          </button>
        </div>
      </section>

      <LockedComboModal
        open={lockedComboModalOpen}
        onClose={() => setLockedComboModalOpen(false)}
        onLogin={login}
      />
    </div>
  );
}
