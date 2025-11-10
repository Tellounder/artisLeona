/**
 * Onboarding screen: invita a registrarse o continuar como invitado antes de entrar al flujo in-app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "hooks/useAuth";
import { useCart } from "hooks/useCart";
import { LoginModal } from "components/layout/LoginModal";
import { OrdersModal } from "components/orders/OrdersModal";
import { DiscountsModal } from "components/discounts/DiscountsModal";
import {
  ProfileModal,
  type ProfileFormValues,
  type ProfileStats,
} from "components/profile/ProfileModal";
import { CancelOrderModal } from "components/orders/CancelOrderModal";
import { api, type ApiOrder, type ApiOrderMessage } from "utils/api";
import { useUserDataLoader } from "hooks/useUserDataLoader";
import {
  buildProfileValues,
  mapOrderItemsToProducts,
  processDiscounts,
  type DiscountEntry,
  type DiscountSnapshot,
} from "utils/orders";
import { isAdminEmail } from "config/admin";
import { useDesignContent } from "hooks/useDesignContent";
import type { ApiDesignContentData } from "utils/api";

type HomeNavState = {
  openOrders?: boolean;
  openDiscounts?: boolean;
  openProfile?: boolean;
  openLogin?: boolean;
  openDeals?: boolean;
};

type HeroSlide = {
  id: string;
  image?: string;
  alt?: string;
};

type DealCard = {
  id: string;
  title: string;
  image: string;
  price: string;
  previousPrice?: string;
  discountLabel?: string;
};

type DesignSingleBlock = {
  kind: "single";
  values?: Record<string, string>;
};

type DesignCollectionBlock = {
  kind: "collection";
  meta?: Record<string, string>;
  items?: Array<{
    id?: string;
    values?: Record<string, string>;
  }>;
};

const isSingleBlock = (block: unknown): block is DesignSingleBlock =>
  Boolean(block && typeof block === "object" && (block as { kind?: string }).kind === "single");

const isCollectionBlock = (block: unknown): block is DesignCollectionBlock =>
  Boolean(block && typeof block === "object" && (block as { kind?: string }).kind === "collection");

const parsePriceNumber = (value: string | undefined) => {
  if (!value) {
    return null;
  }
  const numeric = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
};

const formatPriceDisplay = (value: string | undefined) => {
  const numeric = parsePriceNumber(value);
  if (numeric == null) {
    return value ?? "";
  }
  return `$${numeric.toLocaleString("es-AR")}`;
};

export function Home() {
  const defaultHeroSlides = useMemo<HeroSlide[]>(
    () => [
      { id: "envios", image: "/hero/premium.jpg", alt: "Envíos gratis" },
      { id: "combos", image: "/hero/combos.jpg", alt: "Combos premium" },
      { id: "cuotas", image: "/hero/plato.jpg", alt: "Pagá en cuotas" },
    ],
    []
  );
  const defaultDeals = useMemo<DealCard[]>(
    () => [
      {
        id: "combo-premium",
        title: "Combo Premium · 3 pasos",
        image: "/hero/combos.jpg",
        previousPrice: "$25.900",
        price: "$18.900",
        discountLabel: "27% OFF",
      },
      {
        id: "combo-familiar",
        title: "Combo Familiar · 4 personas",
        image: "/media/combo2.png",
        previousPrice: "$32.500",
        price: "$24.990",
        discountLabel: "23% OFF",
      },
      {
        id: "combo-keto",
        title: "Combo Keto · pollo + vegetales",
        image: "/media/deshuesado.png",
        previousPrice: "$21.400",
        price: "$16.200",
        discountLabel: "24% OFF",
      },
      {
        id: "combo-mini",
        title: "Combo Mini · kids",
        image: "/media/comboinfantil.png",
        price: "$9.900",
      },
    ],
    [],
  );

  const { data: designContent, loading: designLoading } = useDesignContent();

  const getDesignBlock = useCallback(
    (key: string): unknown => {
      if (!designContent || typeof designContent !== "object") {
        return null;
      }
      return (designContent as ApiDesignContentData)?.[key];
    },
    [designContent],
  );

  const noticeValues = useMemo(() => {
    const block = getDesignBlock("notice");
    return isSingleBlock(block) ? block.values ?? {} : {};
  }, [getDesignBlock]);

  const newsValues = useMemo(() => {
    const block = getDesignBlock("news");
    return isSingleBlock(block) ? block.values ?? {} : {};
  }, [getDesignBlock]);

  const signupValues = useMemo(() => {
    const block = getDesignBlock("signup");
    return isSingleBlock(block) ? block.values ?? {} : {};
  }, [getDesignBlock]);

  const heroSlidesFromDesign = useMemo<HeroSlide[]>(() => {
    const block = getDesignBlock("carousel");
    if (!isCollectionBlock(block) || !block.items?.length) {
      return [];
    }
    return (
      block.items
        .map((item, index) => {
          const values = item.values ?? {};
          const image = values.imageUrl?.trim();
          if (!image) {
            return null;
          }
        return {
          id: item.id ?? `slide-${index}`,
          image,
          alt: values.headline || values.subhead || "Campaña destacada",
        };
        })
        .filter((slide) => Boolean(slide)) as HeroSlide[]
    );
  }, [getDesignBlock]);

  const dealsFromDesign = useMemo<DealCard[]>(() => {
    const block = getDesignBlock("deals");
    if (!isCollectionBlock(block) || !block.items?.length) {
      return [];
    }
    return (
      block.items
        .map((item, index) => {
          const values = item.values ?? {};
          const title = values.title?.trim();
          const priceNumber = parsePriceNumber(values.price);
          const compareNumber = parsePriceNumber(values.compareAtPrice);
          if (!title || priceNumber == null) {
          return null;
        }
        const price = formatPriceDisplay(values.price);
        const previousPrice = values.compareAtPrice ? formatPriceDisplay(values.compareAtPrice) : undefined;
        let discountLabel: string | undefined;
        if (compareNumber && compareNumber > priceNumber) {
          const percent = Math.round(((compareNumber - priceNumber) / compareNumber) * 100);
          discountLabel = `${percent}% OFF`;
        } else if (values.badge) {
          discountLabel = values.badge;
        }
        return {
          id: item.id ?? `deal-${index}`,
          title,
          image: values.imageUrl || "/media/combo2.png",
          price,
          previousPrice,
          discountLabel,
        };
        })
        .filter((deal) => Boolean(deal)) as DealCard[]
    );
  }, [getDesignBlock]);

  const heroSlides = heroSlidesFromDesign.length ? heroSlidesFromDesign : defaultHeroSlides;
  const deals = dealsFromDesign.length ? dealsFromDesign : defaultDeals;
  const heroSkeletonActive = designLoading && !heroSlidesFromDesign.length;
  const dealsSkeletonActive = designLoading && !dealsFromDesign.length;

  const marqueeLines = useMemo(() => {
    const primary = noticeValues.title?.trim() || "TODOS NUESTROS COMBOS: ENTRADA · PRINCIPAL · POSTRE";
    const secondary = noticeValues.body?.trim() || primary;
    return [primary, secondary, primary];
  }, [noticeValues]);

  const newsTitleText = newsValues.title?.trim() || "Envío gratis";
  const newsBodyText = newsValues.body?.trim() || "Compra mínima $15.000";
  const signupTitleText = signupValues.title?.trim() || "¡Creá una cuenta y obtené beneficios exclusivos!";
  const signupActionText = signupValues.action?.trim() || "Crear cuenta";

  const loopedSlides = useMemo(() => {
    if (heroSlides.length === 0) {
      return [];
    }
    return [...heroSlides, ...heroSlides, ...heroSlides];
  }, [heroSlides]);
  const baseSlideCount = heroSlides.length;
  const preferredStartIndex = useMemo(() => {
    if (baseSlideCount <= 1) {
      return 0;
    }
    const candidate = baseSlideCount + 1;
    return candidate < loopedSlides.length ? candidate : baseSlideCount;
  }, [baseSlideCount, loopedSlides.length]);
  const [activeSlideIndex, setActiveSlideIndex] = useState(
    () => preferredStartIndex
  );
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const dealsSectionRef = useRef<HTMLElement | null>(null);
  const instantCarouselScroll = useRef(false);
  const { user, backendUserId } = useAuth();
  const { addItem, clearCart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [loginOpen, setLoginOpen] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const [ordersView, setOrdersView] = useState<"user" | "admin">("user");
  const [viewerOrders, setViewerOrders] = useState<ApiOrder[]>([]);
  const [pendingOrders, setPendingOrders] = useState<ApiOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<{
    order: ApiOrder;
    messages: ApiOrderMessage[];
  } | null>(null);
  const [discountsModalOpen, setDiscountsModalOpen] = useState(false);
  const [discountsLoading, setDiscountsLoading] = useState(false);
  const [discountsError, setDiscountsError] = useState<string | null>(null);
  const [activeDiscounts, setActiveDiscounts] = useState<
    DiscountSnapshot["active"]
  >([]);
  const [discountHistory, setDiscountHistory] = useState<
    DiscountSnapshot["history"]
  >([]);
  const [shareCoupons, setShareCoupons] = useState<
    DiscountSnapshot["shareCoupons"]
  >([]);
  const [totalSavings, setTotalSavings] = useState(0);
  const [totalRedemptions, setTotalRedemptions] = useState(0);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileValues, setProfileValues] = useState<ProfileFormValues | null>(
    null
  );
  const [profileStats, setProfileStats] = useState<ProfileStats | null>(null);
  const { ensureUserData } = useUserDataLoader(backendUserId);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);

  const handleReorder = useCallback(
    (order: ApiOrder) => {
      const matched = mapOrderItemsToProducts(order);

      if (matched.length === 0) {
        setOrdersError(
          "Algunos productos ya no están disponibles para repetir este pedido."
        );
        return;
      }

      clearCart();
      matched.forEach(({ product, quantity, side }) => {
        addItem(product, quantity, side);
      });
      setOrdersModalOpen(false);
      navigate("/checkout");
    },
    [addItem, clearCart, navigate]
  );

  const isAdmin = useMemo(
    () => isAdminEmail(user?.email ?? null),
    [user?.email]
  );

  useEffect(() => {
    setActiveSlideIndex(preferredStartIndex);
    instantCarouselScroll.current = true;
  }, [preferredStartIndex]);

  useEffect(() => {
    if (baseSlideCount <= 1) {
      return;
    }

    const id = window.setInterval(() => {
      setActiveSlideIndex((prev) => prev + 1);
    }, 4200);

    return () => window.clearInterval(id);
  }, [baseSlideCount]);

  useEffect(() => {
    if (baseSlideCount <= 1) {
      instantCarouselScroll.current = true;
      setActiveSlideIndex(0);
      return;
    }

    const firstIndex = baseSlideCount;
    const lastIndex = baseSlideCount * 2 - 1;

    if (activeSlideIndex > lastIndex) {
      instantCarouselScroll.current = true;
      setActiveSlideIndex(activeSlideIndex - baseSlideCount);
      return;
    }

    if (activeSlideIndex < firstIndex) {
      instantCarouselScroll.current = true;
      setActiveSlideIndex(activeSlideIndex + baseSlideCount);
    }
  }, [activeSlideIndex, baseSlideCount]);

  useEffect(() => {
    const container = carouselRef.current;
    if (!container) {
      return;
    }

    const slides = container.querySelectorAll<HTMLElement>(
      ".home-carousel__slide"
    );
    if (!slides.length) {
      return;
    }

    const clampedIndex = Math.max(
      0,
      Math.min(activeSlideIndex, slides.length - 1)
    );
    const target = slides[clampedIndex];
    if (!target) {
      return;
    }

    const offset =
      target.offsetLeft - (container.clientWidth - target.clientWidth) / 2;
    container.scrollTo({
      left: offset,
      behavior: instantCarouselScroll.current ? "auto" : "smooth",
    });

    if (instantCarouselScroll.current) {
      instantCarouselScroll.current = false;
    }
  }, [activeSlideIndex]);

  useEffect(() => {
    if (isAdmin) {
      setOrdersView((current) => (current === "admin" ? current : "admin"));
    } else {
      setOrdersView("user");
    }
  }, [isAdmin]);

  const loadActiveOrder = useCallback(async () => {
    if (!backendUserId) {
      setActiveOrder(null);
      return;
    }
    try {
      const response = await api.getActiveOrder(backendUserId, 50);
      setActiveOrder(response);
    } catch (error) {
      console.error("No se pudo obtener el pedido activo", error);
    }
  }, [backendUserId]);

  const loadOrders = useCallback(async () => {
    if (!backendUserId && !isAdmin) {
      return;
    }
    setOrdersLoading(true);
    try {
      const userOrdersPromise = backendUserId
        ? api.getUserOrders(backendUserId, 10)
        : Promise.resolve([]);
      const adminOrdersPromise = isAdmin
        ? api.listOrders({ status: "PENDING", take: 50 })
        : Promise.resolve(null);

      const [userOrders, adminOrders] = await Promise.all([
        userOrdersPromise,
        adminOrdersPromise,
      ]);

      setViewerOrders(userOrders);
      if (isAdmin && adminOrders) {
        setPendingOrders(adminOrders.items);
      } else {
        setPendingOrders([]);
      }
      setOrdersError(null);
      await loadActiveOrder();
    } catch (error) {
      console.error("No se pudieron cargar los pedidos", error);
      setOrdersError(
        "No pudimos cargar los pedidos. Intentalo de nuevo en unos segundos."
      );
    } finally {
      setOrdersLoading(false);
    }
  }, [backendUserId, isAdmin, loadActiveOrder]);

  useEffect(() => {
    if (ordersModalOpen) {
      loadOrders();
    }
  }, [ordersModalOpen, loadOrders]);

  useEffect(() => {
    loadActiveOrder();
  }, [loadActiveOrder]);

  useEffect(() => {
    if (isAdmin && user) {
      navigate("/admin", { replace: true });
    }
  }, [isAdmin, user, navigate]);

  const loadDiscounts = useCallback(
    async (force = false) => {
      if (!backendUserId) {
        setDiscountsError("Necesitás iniciar sesión para ver tus descuentos.");
        return;
      }
      setDiscountsLoading(true);
      try {
        const data = await ensureUserData(force);
        if (!data) {
          throw new Error("Sin datos");
        }
        const discountData = processDiscounts(data.detail);
        setActiveDiscounts(discountData.active);
        setDiscountHistory(discountData.history);
        setShareCoupons(discountData.shareCoupons);
        setTotalSavings(discountData.totalSavings);
        setTotalRedemptions(discountData.totalRedemptions);
        setDiscountsError(null);
      } catch (error) {
        console.error("No se pudieron cargar los descuentos", error);
        setDiscountsError(
          "No pudimos cargar tus descuentos. Probá nuevamente en unos segundos."
        );
      } finally {
        setDiscountsLoading(false);
      }
    },
    [backendUserId, ensureUserData, processDiscounts]
  );

  const loadProfile = useCallback(
    async (force = false) => {
      if (!backendUserId) {
        setProfileError("Necesitás iniciar sesión para editar tu perfil.");
        return;
      }
      setProfileLoading(true);
      try {
        const data = await ensureUserData(force);
        if (!data) {
          throw new Error("Sin datos");
        }
        const profileForm = buildProfileValues(data.detail);
        const discountData = processDiscounts(data.detail);
        setActiveDiscounts(discountData.active);
        setDiscountHistory(discountData.history);
        setShareCoupons(discountData.shareCoupons);
        setTotalSavings(discountData.totalSavings);
        setTotalRedemptions(discountData.totalRedemptions);
        setProfileValues(profileForm);
        const lifetimeNet = parseFloat(data.engagement.lifetimeNetSales ?? "0");
        setProfileStats({
          monthlyOrders: data.engagement.monthlyOrders,
          lifetimeOrders: data.engagement.lifetimeOrders,
          lifetimeNetSales: Number.isNaN(lifetimeNet) ? 0 : lifetimeNet,
          discountUsage: discountData.totalSavings,
          qualifiesForBonus: data.engagement.qualifiesForBonus,
        });
        setProfileError(null);
      } catch (error) {
        console.error("No se pudo cargar el perfil", error);
        setProfileError(
          "No pudimos cargar tu perfil. Reintentá en un momento."
        );
      } finally {
        setProfileLoading(false);
      }
    },
    [backendUserId, ensureUserData, buildProfileValues, processDiscounts]
  );

  const handleCloseOrders = () => {
    setOrdersModalOpen(false);
  };

  const handleShareCoupon = useCallback(
    async (coupon: DiscountSnapshot["shareCoupons"][number]) => {
      if (!backendUserId) {
        window.alert("Necesitás iniciar sesión para compartir tus códigos.");
        return;
      }

      const message = `🔥 Probá Pollos Tello's y conseguí descuentos para tu próximo pedido. Usá mi código ${coupon.code} en https://www.pollostellos.com.ar`; // simple share text
      const shareUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;

      window.open(shareUrl, "_blank", "noopener,noreferrer");

      try {
        await api.activateShareCoupon(backendUserId, coupon.code);
        await loadDiscounts(true);
      } catch (error) {
        console.error("No se pudo marcar el cupón como compartido", error);
      }
    },
    [backendUserId, loadDiscounts]
  );

  const handleSendOrderMessage = useCallback(
    async (orderId: string, message: string) => {
      const text = message.trim();
      if (!text) {
        return;
      }

      try {
        await api.createOrderMessage(orderId, text);
        await loadActiveOrder();
      } catch (error) {
        console.error("No se pudo enviar el mensaje del pedido", error);
        throw error;
      }
    },
    [loadActiveOrder]
  );

  const handleConfirmOrder = async (orderId: string) => {
    try {
      setOrdersLoading(true);
      await api.confirmOrder(orderId);
      await loadOrders();
    } catch (error) {
      console.error("No se pudo confirmar el pedido", error);
      setOrdersError(
        "No pudimos confirmar el pedido. Reintentá en un momento."
      );
      setOrdersLoading(false);
    }
  };

  const handleCloseDiscounts = () => {
    setDiscountsModalOpen(false);
  };

  const handleApplyDiscountFromModal = useCallback(
    (discount: DiscountEntry) => {
      try {
        window.sessionStorage.setItem("pt_checkout_discount", discount.code);
      } catch (error) {
        console.error(
          "No se pudo persistir el código aplicado desde el modal",
          error
        );
      }
      setDiscountsModalOpen(false);
      navigate("/checkout");
    },
    [navigate]
  );

  const handleCloseProfile = () => {
    setProfileModalOpen(false);
    setProfileError(null);
    setProfileSuccess(null);
  };

  const handleCloseCancelModal = () => {
    setCancelModalOpen(false);
    setCancelOrderId(null);
  };

  const handleRequestCancelOrder = (orderId: string) => {
    setCancelOrderId(orderId);
    setCancelModalOpen(true);
  };

  const handleConfirmCancelOrder = async (reason: string | null) => {
    if (!cancelOrderId) {
      setCancelModalOpen(false);
      return;
    }
    try {
      setOrdersLoading(true);
      await api.cancelOrder(cancelOrderId, reason ?? undefined);
      await loadOrders();
      setCancelModalOpen(false);
      setCancelOrderId(null);
    } catch (error) {
      console.error("No se pudo cancelar el pedido", error);
      setOrdersError("No pudimos cancelar el pedido. Probá nuevamente.");
      setOrdersLoading(false);
    }
  };

  const handleSaveProfile = async (values: ProfileFormValues) => {
    if (!backendUserId) {
      setProfileError("No encontramos tu usuario. Volvé a iniciar sesión.");
      return;
    }
    setProfileSaving(true);
    setProfileSuccess(null);
    try {
      await api.updateUserProfile(backendUserId, {
        firstName: values.firstName.trim() || undefined,
        lastName: values.lastName.trim() || undefined,
        displayName: values.displayName.trim() || undefined,
        phone: values.phone.trim() || undefined,
        address: values.addressLine.trim()
          ? {
              line1: values.addressLine.trim(),
              label: "Entrega",
              notes: values.addressNotes.trim()
                ? values.addressNotes.trim()
                : undefined,
            }
          : undefined,
      });
      await loadProfile(true);
      setProfileSuccess("Guardamos tus datos correctamente.");
    } catch (error) {
      console.error("No se pudo guardar el perfil", error);
      setProfileError(
        "No pudimos guardar los cambios. Reintentá en unos segundos."
      );
    } finally {
      setProfileSaving(false);
    }
  };

  useEffect(() => {
    const state = (location.state as HomeNavState | null) ?? null;
    if (!state) {
      return;
    }

    let consumed = false;

    if (state.openOrders) {
      setOrdersView("user");
      setOrdersModalOpen(true);
      loadOrders();
      consumed = true;
    }

    if (state.openDiscounts) {
      setDiscountsModalOpen(true);
      loadDiscounts();
      consumed = true;
    }

    if (state.openDeals) {
      dealsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      consumed = true;
    }

    if (state.openProfile) {
      setProfileSuccess(null);
      setProfileError(null);
      setProfileValues(null);
      setProfileModalOpen(true);
      loadProfile();
      consumed = true;
    }

    if (state.openLogin) {
      setLoginOpen(true);
      consumed = true;
    }

    if (consumed) {
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [
    location.state,
    location.pathname,
    loadOrders,
    loadDiscounts,
    loadProfile,
    navigate,
  ]);

  return (
    <>
      <title>Pollos Tello's | Delivery de Alta Gastronomía en Zona Oeste</title>
      <meta
        name="description"
        content="Pedí online en Pollos Tello's. Disfrutá de nuestros combos premium con entrada, principal y postre. Entrega en menos de 45 minutos en Ciudadela, Villa Real, Versalles y más."
      />
      <div className="home-hero">
        <div className="home-notice" aria-label="Beneficios de los combos">
          <div className="home-notice__track" role="presentation">
            {marqueeLines.map((text, index) => (
              <span key={`notice-line-${index}`}>{text}</span>
            ))}
          </div>
        </div>
        <section className="home-carousel" aria-label="Campañas destacadas" aria-busy={heroSkeletonActive}>
          {heroSkeletonActive ? (
            <div className="home-carousel__skeleton">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={`hero-skeleton-${index}`} className="home-skeleton-block home-carousel__skeleton-card" />
              ))}
            </div>
          ) : (
            <div
              className="andes-carousel-snapped__exhibitor-wrapper andes-carousel-snapped__new-home"
              ref={carouselRef}
            >
              {loopedSlides.map((slide, index) => (
                <div
                  className="home-carousel__slide slider-item"
                  key={`${slide.id}-${index}`}
                  aria-hidden
                >
                  {slide.image ? (
                    <img
                      src={slide.image}
                      alt={slide.alt ?? "Campaña destacada"}
                      loading="lazy"
                    />
                  ) : (
                    <div className="home-carousel__placeholder" />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="news-row" aria-label="Aviso de envío gratis">
          <div className="news-card">
            <svg
              className="news-card__icon"
              viewBox="0 0 20 14"
              role="img"
              aria-label="Camión de reparto"
            >
              <path
                d="M2 2.5h10v6h2.5l1.8-3H18V8.5h1V4.5h-2.2l-1.8 3H12V1.5H1v9h1.5A2.5 2.5 0 1 1 5 13a2.5 2.5 0 0 1-2.35-1.5H3v-1H1V2.5h1Zm13 8A2.5 2.5 0 1 1 12.5 13a2.5 2.5 0 0 1 2.5-2.5Zm0 1A1.5 1.5 0 1 0 16.5 13 1.5 1.5 0 0 0 15 11.5ZM5 11.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
                fill="currentColor"
              />
            </svg>
            <p className="news-card__text">
              <span className="news-card__label">{newsTitleText}</span> {newsBodyText}
            </p>
          </div>
        </section>

        <section
          className="home-deals"
          aria-label="Ofertas destacadas"
          ref={dealsSectionRef}
          aria-busy={dealsSkeletonActive}
        >
          <div className="home-deals__card">
            <header className="home-deals__header">
              <h2>Ofertas</h2>
            </header>
            <ul className={`home-deals__grid${dealsSkeletonActive ? " home-deals__grid--loading" : ""}`}>
              {dealsSkeletonActive
                ? Array.from({ length: 4 }).map((_, index) => (
                    <li className="home-deal-card home-deal-card--skeleton" key={`deal-skeleton-${index}`}>
                      <div className="home-skeleton-block home-deal-card__media" />
                      <div className="home-deal-card__body">
                        <span className="home-skeleton-line" />
                        <div className="home-skeleton-line home-skeleton-line--short" />
                        <div className="home-deal-card__price-block">
                          <span className="home-skeleton-pill" />
                        </div>
                      </div>
                    </li>
                  ))
                : deals.map((deal) => (
                    <li className="home-deal-card" key={deal.id}>
                      <div className="home-deal-card__media" aria-hidden="true">
                        <img src={deal.image} alt="" loading="lazy" />
                      </div>
                      <div className="home-deal-card__body">
                        <span className="home-deal-card__title">{deal.title}</span>
                        <div className="home-deal-card__price-block">
                          {deal.previousPrice && (
                            <span className="home-deal-card__price--previous">{deal.previousPrice}</span>
                          )}
                          <div className="home-deal-card__price-current">
                            <span className="home-deal-card__price">{deal.price}</span>
                            {deal.discountLabel && (
                              <span className="home-deal-card__discount">{deal.discountLabel}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
            </ul>
          </div>
        </section>

        <section className="home-signup-card" aria-label="Recordatorio para registrarse">
          <div className="home-signup-card__content">
            <p className="home-signup-card__title">{signupTitleText}</p>
            <button
              type="button"
              className="home-signup-card__button"
              onClick={() => setLoginOpen(true)}
            >
              {signupActionText}
            </button>
            <p className="home-signup-card__login-hint">
              <span className="home-signup-card__login-row">
                <span>¿Ya tenés cuenta?</span>
                <button
                  type="button"
                  className="home-signup-card__link"
                  onClick={() => setLoginOpen(true)}
                >
                  Ingresá
                </button>
              </span>
            </p>
          </div>
        </section>
      </div>

      <div className="home-shell">
        <section
          className="card home-hero-card"
          aria-labelledby="home-hero-title"
        >
          <header className="home-hero-card__header">
            <span className="home-hero-card__eyebrow">
              Delivery premium en el oeste
            </span>
            <h1 id="home-hero-title" className="home-hero-card__title">
              Delivery de Pollos a las Brasas
            </h1>
            <p className="home-hero-card__subtitle">
              Alta gastronomía sin espera
            </p>
          </header>
          <p className="home-hero-card__copy">
            Abrí el menú desde la barra superior para iniciar sesión, seguir tus
            pedidos, canjear descuentos o continuar como invitado.
          </p>
        </section>

        <section
          className="card home-zone-card"
          aria-labelledby="home-zone-title"
        >
          <header className="home-zone-card__header">
            <h2 id="home-zone-title">Zona de reparto</h2>
            <p className="home-zone-card__copy">
              Entregamos en menos de 45 minutos en los barrios destacados.
            </p>
          </header>
          <div className="zone-marquee" aria-label="Zonas disponibles">
            <div className="zone-marquee__track" aria-hidden>
              <span className="zone-marquee__item">CIUDADELA</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VILLA REAL</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VERSALLES</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VILLA RAFFO</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">CASEROS</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">CIUDADELA</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VILLA REAL</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VERSALLES</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">VILLA RAFFO</span>
              <span className="zone-marquee__bullet">•</span>
              <span className="zone-marquee__item">CASEROS</span>
            </div>
          </div>
          <div className="map-container" aria-label="Cobertura de reparto">
            <img
              src="/mapa.png"
              alt="Mapa de la zona de reparto de Pollos Tello's"
              draggable={false}
            />
            <div className="radar-overlay" aria-hidden="true" />
          </div>
        </section>
        <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
        <OrdersModal
          open={ordersModalOpen}
          onClose={handleCloseOrders}
          loading={ordersLoading}
          error={ordersError}
          viewerOrders={viewerOrders}
          pendingOrders={pendingOrders}
          isAdmin={isAdmin}
          activeView={isAdmin ? ordersView : "user"}
          onViewChange={(view) => setOrdersView(view)}
          onRefresh={loadOrders}
          onConfirm={handleConfirmOrder}
          onCancel={handleRequestCancelOrder}
          onReorder={handleReorder}
          onOpenAdminPanel={
            isAdmin ? () => navigate("/admin/pedidos") : undefined
          }
          activeOrder={activeOrder}
          onSendMessage={handleSendOrderMessage}
          onRefreshActive={loadActiveOrder}
        />
        <DiscountsModal
          open={discountsModalOpen}
          onClose={handleCloseDiscounts}
          loading={discountsLoading}
          error={discountsError}
          totalSavings={totalSavings}
          totalRedemptions={totalRedemptions}
          activeDiscounts={activeDiscounts}
          history={discountHistory}
          shareCoupons={shareCoupons}
          onShareCoupon={handleShareCoupon}
          onRefresh={() => loadDiscounts(true)}
          onApplyDiscount={handleApplyDiscountFromModal}
        />
        <ProfileModal
          open={profileModalOpen}
          onClose={handleCloseProfile}
          loading={profileLoading}
          saving={profileSaving}
          error={profileError}
          success={profileSuccess}
          initialValues={profileValues}
          stats={profileStats}
          onSubmit={handleSaveProfile}
        />
        <CancelOrderModal
          open={cancelModalOpen}
          loading={ordersLoading}
          onClose={handleCloseCancelModal}
          onConfirm={handleConfirmCancelOrder}
        />
      </div>
    </>
  );
}
