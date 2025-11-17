import { useEffect, useMemo, useState, type FC } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "hooks/useCart";
import { useAuth } from "hooks/useAuth";
import { useCustomerSummary } from "hooks/useCustomerSummary";
import { api, type ApiMenuCategory, type ApiMenuItem } from "utils/api";
import { type Combo, type Extra, type Audience } from "utils/constants";
import { ComboCard } from "components/products/ComboCard";
import { ExtrasList } from "components/products/ExtrasList";
import { OverlayPortal } from "components/common/OverlayPortal";
import { Skeleton } from "components/ui/Skeleton";

type MenuVariant = "combos" | "individuales" | "extras";

type BaseSection = {
  id: string;
  slug?: string | null;
  name: string;
  description?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  sortOrder: number;
  isActive: boolean;
};

type ComboSection = BaseSection & {
  variant: "combos" | "individuales";
  combos: Combo[];
};

type ExtrasSection = BaseSection & {
  variant: "extras";
  extras: Extra[];
};

type MenuSectionView = ComboSection | ExtrasSection;

const DEFAULT_TITLES: Record<MenuVariant, string> = {
  combos: "Elegí tu combo",
  individuales: "Platos individuales",
  extras: "Extras / Toppings",
};

const DEFAULT_EYEBROWS: Record<MenuVariant, string> = {
  combos: "Clásicos de la casa",
  individuales: "Para completar tu mesa",
  extras: "Personalizá tu pedido",
};

const PLACEHOLDER_SECTIONS: MenuSectionView[] = [
  {
    id: "placeholder-combos",
    slug: null,
    name: DEFAULT_TITLES.combos,
    description: DEFAULT_EYEBROWS.combos,
    heroTitle: DEFAULT_TITLES.combos,
    heroSubtitle: DEFAULT_EYEBROWS.combos,
    sortOrder: 0,
    isActive: true,
    variant: "combos",
    combos: [],
  },
  {
    id: "placeholder-individuales",
    slug: null,
    name: DEFAULT_TITLES.individuales,
    description: DEFAULT_EYEBROWS.individuales,
    heroTitle: DEFAULT_TITLES.individuales,
    heroSubtitle: DEFAULT_EYEBROWS.individuales,
    sortOrder: 1,
    isActive: true,
    variant: "individuales",
    combos: [],
  },
  {
    id: "placeholder-extras",
    slug: null,
    name: DEFAULT_TITLES.extras,
    description: DEFAULT_EYEBROWS.extras,
    heroTitle: DEFAULT_TITLES.extras,
    heroSubtitle: DEFAULT_EYEBROWS.extras,
    sortOrder: 2,
    isActive: true,
    variant: "extras",
    extras: [],
  },
];

const sortByOrder = <T extends { sortOrder?: number | null }>(items: T[]): T[] => {
  return [...items].sort((a, b) => {
    const orderA = a.sortOrder ?? 0;
    const orderB = b.sortOrder ?? 0;
    return orderA - orderB;
  });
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

const resolveMenuVariant = (category: ApiMenuCategory | null | undefined): MenuVariant => {
  const kind = resolveCategoryKind(category);
  if (kind === "individuales") {
    return "individuales";
  }
  if (kind === "extras") {
    return "extras";
  }
  return "combos";
};

const resolveItemVariant = (item: ApiMenuItem, category: ApiMenuCategory | null | undefined): MenuVariant => {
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

  return resolveMenuVariant(category);
};

const adaptSections = (categories: ApiMenuCategory[]): MenuSectionView[] => {
  const result: MenuSectionView[] = [];

  categories.forEach((category) => {
    const variant = resolveMenuVariant(category);
    const base: BaseSection = {
      id: category.id,
      slug: category.slug,
      name: category.name,
      description: category.description ?? undefined,
      heroTitle: category.heroTitle ?? undefined,
      heroSubtitle: category.heroSubtitle ?? undefined,
      sortOrder: category.sortOrder ?? 0,
      isActive: category.isActive,
    };

    const combos: Combo[] = [];
    const extras: Extra[] = [];

    (category.items ?? []).forEach((item) => {
      const itemVariant = resolveItemVariant(item, category);
      if (itemVariant === "extras") {
        extras.push(mapMenuItemToExtra(item));
        return;
      }
      combos.push(mapMenuItemToCombo(item));
    });

    const sortedCombos = sortByOrder(combos);
    const sortedExtras = sortByOrder(extras);

    if (variant === "extras") {
      if (!sortedExtras.length) {
        return;
      }
      result.push({
        ...base,
        variant: "extras",
        extras: sortedExtras,
      });
      return;
    }

    if (!sortedCombos.length) {
      return;
    }

    const normalizedVariant: ComboSection["variant"] = variant === "individuales" ? "individuales" : "combos";

    result.push({
      ...base,
      variant: normalizedVariant,
      combos: sortedCombos,
    });
  });

  return sortByOrder(result);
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

const LockedComboModal: FC<LockedComboModalProps> = ({ open, onClose, onLogin }) => {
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
  const [sections, setSections] = useState<MenuSectionView[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(true);
  const [sectionsBootstrapped, setSectionsBootstrapped] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadSections = async () => {
      try {
        setSectionsLoading(true);
        const categories = await api.menu.getPublicMenu();
        if (cancelled) {
          return;
        }
        const adapted = adaptSections(categories);
        setSections(adapted);
      } catch (error) {
        if (!cancelled) {
          console.warn("Fallo al obtener el menú desde el backend:", error);
          setSections([]);
        }
      } finally {
        if (!cancelled) {
          setSectionsLoading(false);
          setSectionsBootstrapped(true);
        }
      }
    };

    loadSections();

    return () => {
      cancelled = true;
    };
  }, []);

  const loading = sectionsLoading && !sectionsBootstrapped;

  const visibleSections = useMemo<MenuSectionView[]>(() => {
    return sections
      .filter((section) => section.isActive || !sectionsBootstrapped)
      .map((section) => {
        if (section.variant === "extras") {
          const extras = sortByOrder(filterByAudience(section.extras, isGuest));
          return { ...section, extras } as ExtrasSection;
        }
        const combos = sortByOrder(filterByAudience(section.combos, isGuest));
        return { ...section, combos } as ComboSection;
      })
      .filter((section) => section.variant === "extras" ? section.extras.length > 0 : section.combos.length > 0);
  }, [sections, isGuest, loading, sectionsBootstrapped]);

  const shouldShowSkeletons = loading || (!loading && visibleSections.length === 0);
  const sectionsToRender = shouldShowSkeletons ? PLACEHOLDER_SECTIONS : visibleSections;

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

const ComboCardSkeleton: FC = () => (
  <article className="combo-card combo-card--skeleton" aria-hidden>
    <header className="combo-card__header">
      <Skeleton width="50%" height={18} />
      <div className="combo-card__badges">
        <Skeleton width={56} height={20} radius="full" />
      </div>
    </header>
    <div className="combo-card__media-wrap combo-card__media-wrap--skeleton">
      <Skeleton height={180} radius="lg" />
    </div>
    <div className="combo-card__price-block combo-card__price-block--skeleton">
      <Skeleton width="45%" height={18} />
      <Skeleton width="30%" height={14} />
    </div>
    <div className="combo-card__description combo-card__description--skeleton">
      <Skeleton height={12} />
      <Skeleton height={12} width="80%" />
      <Skeleton height={12} width="65%" />
    </div>
    <div className="combo-card__controls combo-card__controls--solo combo-card__controls--skeleton">
      <Skeleton height={42} width="100%" radius="full" />
    </div>
  </article>
);

const ComboSliderSkeleton: FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="menu-section__slider menu-combos__slider menu-combos__slider--skeleton" role="presentation">
    {Array.from({ length: count }).map((_, index) => (
      <div className="menu-combos__slide" key={`combo-skeleton-${index}`}>
        <ComboCardSkeleton />
      </div>
    ))}
  </div>
);

  return (
    <div className="menu-shell">
      <UserSection />

      {sectionsToRender.map((section) => {
        if (section.variant === "extras") {
          const title = section.heroTitle?.trim() || section.name || DEFAULT_TITLES.extras;
          const subtitle = section.heroSubtitle?.trim() || section.description || DEFAULT_EYEBROWS.extras;
          return (
            <ExtrasList
              key={section.id}
              extras={section.extras}
              loading={shouldShowSkeletons}
              title={title}
              description={subtitle}
            />
          );
        }

        const combos = section.combos;
        const title = section.heroTitle?.trim() || section.name || DEFAULT_TITLES[section.variant];
        const eyebrow = section.heroSubtitle?.trim() || section.description || DEFAULT_EYEBROWS[section.variant];
        const hint = combos.length > 1 ? "Deslizá para ver todas las opciones" : null;

        const showSkeleton = shouldShowSkeletons;

        return (
          <section className="menu-section" key={section.id} aria-label={title}>
            <header className="menu-section__header">
              <div>
                {eyebrow && <span className="menu-section__eyebrow">{eyebrow}</span>}
                <h2 className="menu-section__title">{title}</h2>
              </div>
              {hint && <p className="menu-section__hint">{hint}</p>}
            </header>
            {showSkeleton ? (
              <ComboSliderSkeleton />
            ) : (
              <div className="menu-section__slider menu-combos__slider" role="list">
                {combos.map(renderCombo)}
              </div>
            )}
          </section>
        );
      })}

      {sectionsBootstrapped && !shouldShowSkeletons && visibleSections.length === 0 && (
        <section className="card menu-empty">
          <h3 className="menu-empty__title">Estamos actualizando el menú</h3>
          <p className="menu-empty__copy">
            En cuanto el equipo publique nuevos productos desde el panel administrativo los vas a ver acá mismo.
            Volvé en unos instantes o consultá directo por WhatsApp.
          </p>
        </section>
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
