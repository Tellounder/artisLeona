import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ApiMenuCategory, type ApiMenuItem } from "utils/api";
import { formatCurrency } from "utils/orders";
import publishStyles from "../../pages/admin/AdminPublish.module.css";
import { Skeleton, SkeletonText } from "components/ui/Skeleton";
import type { Audience } from "utils/constants";

const FIELD_LIMITS = {
  title: 28,
  shortName: 14,
  description: 160,
  badge: 12,
  optionLabel: 18,
  optionDescription: 80,
};

const getCharMetrics = (value: string, limit: number) => {
  const length = value.length;
  const remaining = limit - length;
  const warningThreshold = Math.min(5, Math.ceil(limit * 0.2));
  return {
    length,
    remaining,
    isWarning: remaining <= warningThreshold,
  };
};

const clampText = (value: string | null | undefined, limit: number) => {
  const safe = value ?? "";
  return safe.length > limit ? safe.slice(0, limit) : safe;
};

const AUDIENCE_OPTIONS: Array<{ value: Audience; label: string; description: string; helper?: string }> = [
  {
    value: "all",
    label: "Todos los clientes",
    description: "Lo ven invitados y registrados en la carta y el checkout.",
  },
  {
    value: "registered",
    label: "Solo registrados",
    description: "Los invitados lo ven bloqueado hasta iniciar sesión.",
    helper: "Útil para beneficios premium o combos nivel dios.",
  },
  {
    value: "guest",
    label: "Solo invitados",
    description: "Solo aparece antes de iniciar sesión (ej. bienvenida).",
  },
];

type MenuSection = "combos" | "individuales" | "extras";

const MENU_SECTION_OPTIONS: Array<{ value: MenuSection; label: string; description: string }> = [
  {
    value: "combos",
    label: "Combos",
    description: "Se muestra en el carrusel principal.",
  },
  {
    value: "individuales",
    label: "Individuales",
    description: "Bloque de platos individuales.",
  },
  {
    value: "extras",
    label: "Extras / Toppings",
    description: "Tarjetas pequeñas con extras y toppings.",
  },
];

const MENU_SECTION_LABELS: Record<MenuSection, string> = {
  combos: "Combos",
  individuales: "Individuales",
  extras: "Extras / Toppings",
};

type MenuCategoryFormState = {
  name: string;
  description: string;
  heroTitle: string;
  heroSubtitle: string;
  sortOrder: string;
  isActive: boolean;
};

type MenuItemOptionFormState = {
  label: string;
  description: string;
  priceModifier: string;
  sortOrder: string;
  isDefault: boolean;
};

type MenuItemFormState = {
  categoryId: string;
  name: string;
  shortName: string;
  description: string;
  imageUrl: string;
  badgeLabel: string;
  highlight: boolean;
  basePrice: string;
  originalPrice: string;
  requiresSide: boolean;
  isShareable: boolean;
  isVisible: boolean;
  sortOrder: string;
  audience: Audience;
  section: MenuSection;
  metadata: Record<string, unknown>;
  options: MenuItemOptionFormState[];
};

const createEmptyCategoryDraft = (): MenuCategoryFormState => ({
  name: "",
  description: "",
  heroTitle: "",
  heroSubtitle: "",
  sortOrder: "",
  isActive: true,
});

const createEmptyItemDraft = (categoryId: string, section: MenuSection): MenuItemFormState => ({
  categoryId,
  name: "",
  shortName: "",
  description: "",
  imageUrl: "",
  badgeLabel: "",
  highlight: false,
  basePrice: "",
  originalPrice: "",
  requiresSide: false,
  isShareable: true,
  isVisible: true,
  sortOrder: "",
  audience: "all",
  section,
  metadata: {},
  options: [],
});

const createOptionDraft = (sortOrder: number, seed?: Partial<MenuItemOptionFormState>): MenuItemOptionFormState => ({
  label: clampText(seed?.label, FIELD_LIMITS.optionLabel),
  description: clampText(seed?.description, FIELD_LIMITS.optionDescription),
  priceModifier: seed?.priceModifier ?? "",
  sortOrder: seed?.sortOrder ?? String(sortOrder),
  isDefault: seed?.isDefault ?? false,
});

const hydrateCategoryDraft = (category: ApiMenuCategory): MenuCategoryFormState => ({
  name: category.name ?? "",
  description: category.description ?? "",
  heroTitle: category.heroTitle ?? "",
  heroSubtitle: category.heroSubtitle ?? "",
  sortOrder: String(category.sortOrder ?? ""),
  isActive: category.isActive,
});

const hydrateItemDraft = (item: ApiMenuItem, fallbackSection: MenuSection): MenuItemFormState => {
  const rawMetadata =
    typeof item.metadata === "object" && item.metadata !== null
      ? { ...(item.metadata as Record<string, unknown>) }
      : {};

  const metadataSectionRaw =
    typeof rawMetadata["section"] === "string" ? (rawMetadata["section"] as string).toLowerCase() : null;

  if ("section" in rawMetadata) delete rawMetadata.section;
  if ("audience" in rawMetadata) delete rawMetadata.audience;

  const normalizeSection = (value: string | null): MenuSection => {
    if (value === "individuales") return "individuales";
    if (value === "extras" || value === "toppings") return "extras";
    if (value === "combos") return "combos";
    return fallbackSection;
  };

  return {
    categoryId: item.categoryId,
    name: clampText(item.name, FIELD_LIMITS.title),
    shortName: clampText(item.shortName, FIELD_LIMITS.shortName),
    description: clampText(item.description, FIELD_LIMITS.description),
    imageUrl: item.imageUrl ?? "",
    badgeLabel: clampText(item.badgeLabel, FIELD_LIMITS.badge),
    highlight: item.highlight,
    basePrice: String(item.basePrice ?? ""),
    originalPrice: item.originalPrice != null ? String(item.originalPrice) : "",
    requiresSide: item.requiresSide,
    isShareable: item.isShareable,
    isVisible: item.isVisible,
    sortOrder: String(item.sortOrder ?? ""),
    audience: resolveAudience(item),
    section: normalizeSection(metadataSectionRaw),
    metadata: rawMetadata,
    options: item.options.length
      ? item.options.map((option) =>
          createOptionDraft(option.sortOrder ?? 0, {
            label: option.label,
            description: option.description ?? "",
            priceModifier: option.priceModifier != null ? String(option.priceModifier) : "",
            isDefault: option.isDefault,
          }),
        )
      : [],
  };
};

const parseOptionalNumber = (value: string, label: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new Error(`El valor de ${label} no es válido.`);
  }
  return parsed;
};

const parseRequiredPositive = (value: string, label: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`Completá ${label}.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`El valor de ${label} no es válido.`);
  }
  return parsed;
};

const normalizeImageValue = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  if (/^data:image\//i.test(trimmed)) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  throw new Error("La imagen debe ser una URL http(s) o un archivo de imagen en base64.");
};

const resolveCategoryKind = (
  category: ApiMenuCategory | null | undefined,
): "combo" | "individual" | "extra" | "generic" => {
  const slug = category?.slug?.toLowerCase() ?? "";
  const name = category?.name?.toLowerCase() ?? "";

  if (slug.includes("extra") || slug.includes("topping") || name.includes("extra") || name.includes("topping")) {
    return "extra";
  }

  if (slug.includes("individual") || slug.includes("plato") || name.includes("individual") || name.includes("plato")) {
    return "individual";
  }

  if (slug.includes("combo") || slug.includes("promo") || name.includes("combo") || name.includes("promo")) {
    return "combo";
  }

  return "generic";
};

const resolveMenuSection = (category: ApiMenuCategory | null | undefined): MenuSection => {
  const kind = resolveCategoryKind(category);
  switch (kind) {
    case "individual":
      return "individuales";
    case "extra":
      return "extras";
    default:
      return "combos";
  }
};

const resolveAudience = (item: ApiMenuItem): Audience => {
  const rawMetadata = (item.metadata ?? {}) as Record<string, unknown>;
  const metadataAudienceValue = rawMetadata && typeof rawMetadata["audience"] === "string"
    ? (rawMetadata["audience"] as string)
    : null;

  if (item.isLocked) {
    return "registered";
  }

  if (metadataAudienceValue === "guest") {
    return "guest";
  }

  return "all";
};

const resolveItemSection = (item: ApiMenuItem, categories: ApiMenuCategory[]): MenuSection => {
  const rawMetadata = (item.metadata ?? {}) as Record<string, unknown>;
  const metadataSection =
    typeof rawMetadata["section"] === "string" ? (rawMetadata["section"] as string).toLowerCase() : null;

  if (metadataSection === "individuales") return "individuales";
  if (metadataSection === "extras" || metadataSection === "toppings") return "extras";
  if (metadataSection === "combos") return "combos";

  const category = categories.find((candidate) => candidate.id === item.categoryId) ?? null;
  return resolveMenuSection(category);
};

const MAX_RAW_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB máximo para el archivo original
const MAX_OPTIMIZED_IMAGE_SIZE = 65 * 1024; // ≈65 KB para que el base64 quede <100 KB
const MAX_BASE64_LENGTH = 96_000; // longitud máxima de la URL base64 resultante
const MAX_IMAGE_DIMENSION = 1200; // píxeles (lado mayor)

type OptimizedImage = {
  dataUrl: string;
  optimizedBytes: number;
  width: number;
  height: number;
  quality: number;
};

const readBlobAsDataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No pudimos leer la imagen optimizada."));
    reader.readAsDataURL(blob);
  });

const loadImageForCanvas = async (file: File) => {
  const objectURL = URL.createObjectURL(file);

  const dispose = () => URL.revokeObjectURL(objectURL);

  if ("createImageBitmap" in window && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => {
          ctx.drawImage(bitmap, 0, 0, width, height);
        },
        dispose: () => {
          bitmap.close();
          dispose();
        },
      };
    } catch (error) {
      dispose();
      throw error;
    }
  }

  const imageElement = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No pudimos procesar la imagen."));
    img.src = objectURL;
  });

  return {
    width: imageElement.naturalWidth,
    height: imageElement.naturalHeight,
    draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      ctx.drawImage(imageElement, 0, 0, width, height);
    },
    dispose,
  };
};

const optimizeImageFile = async (file: File): Promise<OptimizedImage> => {
  const image = await loadImageForCanvas(file);
  const maxSide = Math.max(image.width, image.height) || 1;
  const scale = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    image.dispose();
    throw new Error("No pudimos preparar el lienzo para la imagen.");
  }

  ctx.clearRect(0, 0, width, height);
  image.draw(ctx, width, height);
  image.dispose();

  let quality = 0.82;
  let blob: Blob | null = null;
  const mime = "image/webp";

  for (let attempt = 0; attempt < 6; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
    if (!blob) {
      break;
    }
    if (blob.size <= MAX_OPTIMIZED_IMAGE_SIZE || quality <= 0.5) {
      break;
    }
    quality -= 0.1;
  }

  if (!blob) {
    throw new Error("No pudimos optimizar la imagen.");
  }

  if (blob.size > MAX_OPTIMIZED_IMAGE_SIZE) {
    throw new Error("La imagen sigue siendo muy pesada después de optimizarla. Probá con otra o reducila un poco más.");
  }

  const dataUrl = await readBlobAsDataURL(blob);

  if (dataUrl.length > MAX_BASE64_LENGTH) {
    throw new Error("La imagen optimizada sigue siendo demasiado grande para enviarla.");
  }

  return {
    dataUrl,
    optimizedBytes: blob.size,
    width,
    height,
    quality,
  };
};

export function AdminPublishSection() {
  const [menuCategories, setMenuCategories] = useState<ApiMenuCategory[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuRefreshing, setMenuRefreshing] = useState(false);
  const [menuInitialized, setMenuInitialized] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [menuFeedback, setMenuFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<MenuCategoryFormState>(createEmptyCategoryDraft());
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemDraft, setItemDraft] = useState<MenuItemFormState>(createEmptyItemDraft("", "combos"));
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [itemActionLoading, setItemActionLoading] = useState<string | null>(null);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageInfo, setImageInfo] = useState<{ original: number; optimized: number; dimensions: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const titleMetrics = useMemo(() => getCharMetrics(itemDraft.name, FIELD_LIMITS.title), [itemDraft.name]);
  const shortNameMetrics = useMemo(() => getCharMetrics(itemDraft.shortName, FIELD_LIMITS.shortName), [itemDraft.shortName]);
  const descriptionMetrics = useMemo(() => getCharMetrics(itemDraft.description, FIELD_LIMITS.description), [itemDraft.description]);
  const badgeMetrics = useMemo(() => getCharMetrics(itemDraft.badgeLabel, FIELD_LIMITS.badge), [itemDraft.badgeLabel]);

  const pricingPreview = useMemo(() => {
    const base = Number(itemDraft.basePrice);
    const original = Number(itemDraft.originalPrice);
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(original) || original <= base) {
      return null;
    }
    const savings = original - base;
    const percentage = Math.round((savings / original) * 100);
    return { savings, percentage };
  }, [itemDraft.basePrice, itemDraft.originalPrice]);

  useEffect(() => {
    if (!menuFeedback) {
      return;
    }
    const timer = window.setTimeout(() => setMenuFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [menuFeedback]);

  useEffect(() => {
    const meta = itemDraft.metadata;
    if (!meta) {
      setImageInfo(null);
      return;
    }
    const original = typeof meta.imageOriginalSize === "number" ? meta.imageOriginalSize : null;
    const optimized = typeof meta.imageOptimizedSize === "number" ? meta.imageOptimizedSize : null;
    const dimensions = typeof meta.imageDimensions === "string" ? meta.imageDimensions : null;

    if (original && optimized && dimensions) {
      setImageInfo({ original, optimized, dimensions });
    } else {
      setImageInfo(null);
    }
  }, [itemDraft.metadata]);

  const loadMenuCatalog = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (mode === "initial") {
        setMenuLoading(true);
      } else {
        setMenuRefreshing(true);
      }

      try {
        const categories = await api.menu.listCategories(true);
        setMenuCategories(categories);
        setMenuError(null);
        setSelectedCategoryId((current) => {
          if (!categories.length) {
            return null;
          }
          if (current && categories.some((cat) => cat.id === current)) {
            return current;
          }
          return categories[0].id;
        });
        return categories;
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : "No pudimos cargar el catálogo.";
        setMenuError(message);
        setMenuFeedback({ kind: "error", message });
        throw error;
      } finally {
        if (mode === "initial") {
          setMenuLoading(false);
        } else {
          setMenuRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!menuInitialized) {
      loadMenuCatalog("initial")
        .catch(() => void 0)
        .finally(() => setMenuInitialized(true));
    }
  }, [menuInitialized, loadMenuCatalog]);

  const currentCategory = useMemo(() => {
    if (!menuCategories.length) {
      return null;
    }
    if (selectedCategoryId) {
      const found = menuCategories.find((category) => category.id === selectedCategoryId);
      if (found) {
        return found;
      }
    }
    return menuCategories[0];
  }, [menuCategories, selectedCategoryId]);

  const visibleCount = currentCategory ? currentCategory.items.filter((item) => item.isVisible).length : 0;
  const totalCount = currentCategory?.items.length ?? 0;

  const handleRefreshMenu = () => {
    loadMenuCatalog("refresh").catch(() => void 0);
  };

  const openCreateCategory = () => {
    setCategoryDraft(createEmptyCategoryDraft());
    setEditingCategoryId(null);
    setCategoryModalOpen(true);
  };

  const openEditCategory = (category: ApiMenuCategory) => {
    setCategoryDraft(hydrateCategoryDraft(category));
    setEditingCategoryId(category.id);
    setCategoryModalOpen(true);
  };

  const closeCategoryModal = () => {
    setCategoryModalOpen(false);
    setCategoryDraft(createEmptyCategoryDraft());
    setEditingCategoryId(null);
  };

  const openCreateItem = () => {
    const categoryId = selectedCategoryId ?? menuCategories[0]?.id ?? "";
    const category = menuCategories.find((candidate) => candidate.id === categoryId) ?? null;
    setItemDraft(createEmptyItemDraft(categoryId, resolveMenuSection(category)));
    setEditingItemId(null);
    setItemModalOpen(true);
  };

  const openEditItem = (item: ApiMenuItem) => {
    const category = menuCategories.find((candidate) => candidate.id === item.categoryId) ?? null;
    setItemDraft(hydrateItemDraft(item, resolveMenuSection(category)));
    setEditingItemId(item.id);
    setItemModalOpen(true);
  };

  const closeItemModal = () => {
    setItemModalOpen(false);
    setEditingItemId(null);
    setItemDraft(() => {
      const fallbackCategoryId = selectedCategoryId ?? menuCategories[0]?.id ?? "";
      const category = menuCategories.find((candidate) => candidate.id === fallbackCategoryId) ?? null;
      return createEmptyItemDraft(fallbackCategoryId, resolveMenuSection(category));
    });
    setImageProcessing(false);
    setImageInfo(null);
    setImageError(null);
  };

  const handleImageFileChange = useCallback(
    async (file: File | null) => {
      if (!file) {
        setImageError(null);
        setImageInfo(null);
        return;
      }

      if (!file.type.startsWith("image/")) {
        const message = "El archivo debe ser una imagen (JPG, PNG, WebP).";
        setImageError(message);
        setMenuFeedback({ kind: "error", message });
        return;
      }

      if (file.size > MAX_RAW_IMAGE_SIZE) {
        const mb = file.size / (1024 * 1024);
        const message = `La imagen pesa ${mb.toFixed(2)} MB. Subí una imagen de hasta 5 MB para optimizarla automáticamente.`;
        setImageError(message);
        setMenuFeedback({ kind: "error", message });
        return;
      }

      try {
        setImageProcessing(true);
        const optimized = await optimizeImageFile(file);

        setItemDraft((prev) => {
          const metadata = { ...(prev.metadata ?? {}) };
          metadata.imageName = file.name;
          metadata.imageOriginalSize = file.size;
          metadata.imageOptimizedSize = optimized.optimizedBytes;
          metadata.imageDimensions = `${optimized.width}x${optimized.height}`;
          metadata.imageQuality = Number(optimized.quality.toFixed(2));
          metadata.imageType = file.type;
          metadata.imageMime = "image/webp";

          return {
            ...prev,
            imageUrl: optimized.dataUrl,
            metadata,
          };
        });

        setImageError(null);
        setImageInfo({
          original: file.size,
          optimized: optimized.optimizedBytes,
          dimensions: `${optimized.width}×${optimized.height}`,
        });

        const optimizedKb = (optimized.optimizedBytes / 1024).toFixed(1);
        setMenuFeedback({ kind: "success", message: `Imagen optimizada a ${optimizedKb} KB.` });
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : "No pudimos procesar la imagen seleccionada.";
        setImageError(message);
        setImageInfo(null);
        setItemDraft((prev) => {
          const metadata = { ...(prev.metadata ?? {}) };
          delete metadata.imageName;
          delete metadata.imageOriginalSize;
          delete metadata.imageOptimizedSize;
          delete metadata.imageDimensions;
          delete metadata.imageQuality;
          delete metadata.imageType;
          delete metadata.imageMime;
          return {
            ...prev,
            imageUrl: prev.imageUrl,
            metadata,
          };
        });
        setMenuFeedback({ kind: "error", message });
      } finally {
        setImageProcessing(false);
      }
    },
    [],
  );

  const handleClearImage = () => {
    setItemDraft((prev) => {
      const metadata = { ...(prev.metadata ?? {}) };
      delete metadata.imageName;
      delete metadata.imageOriginalSize;
      delete metadata.imageOptimizedSize;
      delete metadata.imageDimensions;
      delete metadata.imageQuality;
      delete metadata.imageType;
      delete metadata.imageMime;
      return {
        ...prev,
        imageUrl: "",
        metadata,
      };
    });
    setImageError(null);
    setImageInfo(null);
    setImageProcessing(false);
  };

  const handleCategorySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCategory(true);
    try {
      const payload = {
        name: categoryDraft.name.trim(),
        description: categoryDraft.description.trim() || undefined,
        heroTitle: categoryDraft.heroTitle.trim() || undefined,
        heroSubtitle: categoryDraft.heroSubtitle.trim() || undefined,
        sortOrder: categoryDraft.sortOrder.trim() ? Number(categoryDraft.sortOrder) : undefined,
        isActive: categoryDraft.isActive,
      };

      if (!payload.name) {
        throw new Error("Ingresá el nombre de la sección.");
      }

      if (payload.sortOrder !== undefined && !Number.isFinite(payload.sortOrder)) {
        throw new Error("El orden de la sección no es válido.");
      }

      if (editingCategoryId) {
        await api.menu.updateCategory(editingCategoryId, payload);
        setMenuFeedback({ kind: "success", message: "Sección actualizada correctamente." });
      } else {
        const created = await api.menu.createCategory(payload);
        setMenuFeedback({ kind: "success", message: "Nueva sección creada." });
        setSelectedCategoryId(created.id);
      }

      closeCategoryModal();
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No se pudo guardar la sección.";
      setMenuError(message);
      setMenuFeedback({ kind: "error", message });
    } finally {
      setSavingCategory(false);
    }
  };

  const handleItemSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      if (!itemDraft.categoryId) {
        throw new Error("Elegí la sección donde se publicará este producto.");
      }

      const basePrice = parseRequiredPositive(itemDraft.basePrice, "precio base");
      const originalPrice = parseOptionalNumber(itemDraft.originalPrice, "precio original");
      const sortOrder = parseOptionalNumber(itemDraft.sortOrder, "orden de presentación");

      const audience = itemDraft.audience;
      const imageUrl = normalizeImageValue(itemDraft.imageUrl);
      const options =
        itemDraft.options.length > 0
          ? itemDraft.options
              .map((option, index) => {
                if (!option.label.trim()) {
                  return null;
                }
                const priceModifier = parseOptionalNumber(option.priceModifier, `precio del adicional "${option.label || index + 1}"`);
                const optionSort = parseOptionalNumber(option.sortOrder, "orden del adicional");
                return {
                  label: option.label.trim(),
                  description: option.description.trim() || undefined,
                  priceModifier,
                  sortOrder: optionSort ?? index,
                  isDefault: option.isDefault,
                };
              })
              .filter((value): value is NonNullable<typeof value> => Boolean(value))
          : undefined;

      const nextMetadata: Record<string, unknown> = {
        ...(itemDraft.metadata ?? {}),
      };

      if (audience === "guest") {
        nextMetadata.audience = "guest";
      } else if (audience === "registered") {
        nextMetadata.audience = "registered";
      } else if ("audience" in nextMetadata) {
        delete nextMetadata.audience;
      }

      nextMetadata.section = itemDraft.section;

      const metadataPayload = Object.keys(nextMetadata).length > 0 ? nextMetadata : undefined;

      const payload = {
        categoryId: itemDraft.categoryId,
        name: itemDraft.name.trim(),
        shortName: itemDraft.shortName.trim() || undefined,
        description: itemDraft.description.trim() || undefined,
        imageUrl,
        badgeLabel: itemDraft.badgeLabel.trim() || undefined,
        highlight: itemDraft.highlight,
        basePrice,
        originalPrice,
        isLocked: audience === "registered",
        requiresSide: itemDraft.requiresSide,
        isShareable: itemDraft.isShareable,
        isVisible: itemDraft.isVisible,
        sortOrder,
        metadata: metadataPayload,
        options,
      };

      if (!payload.name) {
        throw new Error("Completá el título del producto.");
      }

      setSavingItem(true);
      if (editingItemId) {
        await api.menu.updateItem(editingItemId, payload);
        setMenuFeedback({ kind: "success", message: "Producto actualizado." });
      } else {
        await api.menu.createItem(payload);
        setMenuFeedback({ kind: "success", message: "Producto publicado." });
      }

      closeItemModal();
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No se pudo guardar el producto.";
      setMenuError(message);
      setMenuFeedback({ kind: "error", message });
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleItemVisibility = async (item: ApiMenuItem) => {
    setItemActionLoading(item.id);
    try {
      await api.menu.updateItemVisibility(item.id, !item.isVisible);
      setMenuFeedback({
        kind: "success",
        message: item.isVisible ? "Producto oculto del menú." : "Producto publicado nuevamente.",
      });
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos actualizar la visibilidad.";
      setMenuFeedback({ kind: "error", message });
      setMenuError(message);
    } finally {
      setItemActionLoading(null);
    }
  };

  const handleRemoveItem = async (item: ApiMenuItem) => {
    const confirmed = window.confirm(
      `¿Eliminar "${item.name}" del catálogo? Podés volver a crearlo cuando quieras.`,
    );
    if (!confirmed) {
      return;
    }

    setItemActionLoading(item.id);
    try {
      await api.menu.removeItem(item.id, true);
      setMenuCategories((prev) =>
        prev
          .map((category) =>
            category.id === item.categoryId
              ? { ...category, items: category.items.filter((candidate) => candidate.id !== item.id) }
              : category,
          )
          .map((category) =>
            category.items.length === 0
              ? { ...category, items: [] }
              : category,
          ),
      );
      setMenuFeedback({ kind: "success", message: "Producto eliminado del catálogo." });
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos eliminar el producto.";
      setMenuFeedback({ kind: "error", message });
      setMenuError(message);
    } finally {
      setItemActionLoading(null);
    }
  };

  const addOptionRow = () => {
    setItemDraft((prev) => ({
      ...prev,
      options: [...prev.options, createOptionDraft(prev.options.length)],
    }));
  };

  const updateOptionField = (index: number, field: keyof MenuItemOptionFormState, value: string | boolean) => {
    setItemDraft((prev) => ({
      ...prev,
      options: prev.options.map((option, optionIndex) => {
        if (optionIndex !== index) {
          return field === "isDefault" && value === true ? { ...option, isDefault: false } : option;
        }

        if (field === "isDefault") {
          return {
            ...option,
            isDefault: Boolean(value),
          };
        }

        return {
          ...option,
          [field]: String(value),
        };
      }),
    }));
  };

  const removeOptionRow = (index: number) => {
    setItemDraft((prev) => ({
      ...prev,
      options: prev.options.filter((_, optionIndex) => optionIndex !== index),
    }));
  };

  const categorySkeleton = (
    <div className={publishStyles.publishSidebarSkeleton}>
      <Skeleton height={22} width="70%" />
      <Skeleton height={14} width="45%" />
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={`cat-skeleton-${index}`} height={56} radius="lg" />
      ))}
    </div>
  );

  const itemsSkeleton = (
    <div className={publishStyles.publishItemsSkeleton}>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={`item-skeleton-${index}`} className={publishStyles.publishCard}>
          <Skeleton height={140} radius="lg" />
          <Skeleton height={18} width="80%" />
          <SkeletonText lines={2} width="90%" />
          <Skeleton height={20} width="40%" />
          <Skeleton height={32} radius="lg" />
        </div>
      ))}
    </div>
  );

  const renderItemPreview = (item: ApiMenuItem) => {
    const hasImage = Boolean(item.imageUrl);
    const hasDiscount = item.originalPrice != null && item.originalPrice > item.basePrice;
    const savingsValue = hasDiscount && item.originalPrice != null ? item.originalPrice - item.basePrice : 0;
    const savingsPercent =
      hasDiscount && item.originalPrice
        ? Math.round((savingsValue / item.originalPrice) * 100)
        : 0;
    const itemAudience = resolveAudience(item);
    const previewSection = resolveItemSection(item, menuCategories);

    if (previewSection === "extras") {
      return (
        <article className="extras-list__item extras-list__item--preview" aria-hidden>
          <h4 className="extras-list__item-title">{item.name}</h4>
          <div className="extras-list__media">
            {hasImage ? (
              <img src={item.imageUrl ?? ""} alt="" className="extras-list__image" loading="lazy" />
            ) : (
              <div className="extras-list__thumb" aria-hidden />
            )}
          </div>
          <div className="extras-list__bottom">
            <div className="extras-list__price-badge">{formatCurrency(item.basePrice)}</div>
            <button type="button" className="btn-primary extras-list__add" disabled>
              Vista previa
            </button>
          </div>
        </article>
      );
    }

    const priceContent = (
      <span className="combo-card__price">
        {hasDiscount && item.originalPrice != null && (
          <span className="combo-card__price-original">{formatCurrency(item.originalPrice)}</span>
        )}
        <span className="combo-card__price-current">{formatCurrency(item.basePrice)}</span>
        {hasDiscount && (
          <span className="combo-card__savings" aria-hidden>
            Ahorra {formatCurrency(savingsValue)}
            {savingsPercent >= 5 ? ` · ${savingsPercent}%` : ""}
          </span>
        )}
      </span>
    );

    const renderPriceTag = (mode: "overlay" | "inline") => (
      <div
        className={`combo-card__price-tag ${
          mode === "overlay" ? "combo-card__price-tag--overlay" : "combo-card__price-tag--inline"
        }`}
      >
        {priceContent}
      </div>
    );

    return (
      <article className="combo-card combo-card--preview" aria-hidden>
        <header className="combo-card__header">
          <h3 className="combo-card__title">{item.name}</h3>
          <div className="combo-card__badges">
            {item.badgeLabel && (
              <span className="combo-card__badge">
                <span>{item.badgeLabel}</span>
              </span>
            )}
            {item.highlight && (
              <span className="combo-card__badge combo-card__badge--promo">
                <span>Destacado</span>
              </span>
            )}
            {itemAudience === "registered" && (
              <span className="combo-card__badge">
                <span>Registrados</span>
              </span>
            )}
            {itemAudience === "guest" && (
              <span className="combo-card__badge">
                <span>Invitados</span>
              </span>
            )}
          </div>
        </header>
        {hasImage ? (
          <div className="combo-card__media-wrap" aria-hidden>
            <div className="combo-card__media">
              <img src={item.imageUrl ?? ""} alt="" loading="lazy" />
            </div>
            {renderPriceTag("overlay")}
          </div>
        ) : (
          renderPriceTag("inline")
        )}
        {item.description && <p className="combo-card__description">{item.description}</p>}
        <div className="combo-card__controls combo-card__controls--solo">
          <button className="btn-primary combo-card__button" type="button" disabled>
            <span className="combo-card__btn-text">
              <span>Vista</span>
              <span>previa</span>
            </span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <>
      <section className={publishStyles.publishWorkspace}>
        <aside className={publishStyles.publishSidebar}>
          <div className={publishStyles.publishSidebarHeader}>
            <div>
              <h3>Secciones del menú</h3>
              <span>Gestioná combos, individuales y extras.</span>
            </div>
            <button
              type="button"
              className="chip-action chip-action--neutral"
              onClick={handleRefreshMenu}
              disabled={menuRefreshing || menuLoading}
            >
              {menuRefreshing ? "Actualizando…" : "Actualizar"}
            </button>
          </div>
          {menuLoading && !menuInitialized ? (
            categorySkeleton
          ) : menuCategories.length === 0 ? (
            <div className={publishStyles.publishEmpty}>
              <p>No hay secciones configuradas todavía.</p>
              <p>Creá una categoría para empezar a publicar productos.</p>
              <button type="button" className="btn-primary btn-pill" onClick={openCreateCategory}>
                Nueva sección
              </button>
            </div>
          ) : (
            <>
              <div className={publishStyles.publishCategoryList}>
                {menuCategories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className={`${publishStyles.publishCategoryButton}${
                      selectedCategoryId === category.id ? " is-active" : ""
                    }`}
                    onClick={() => setSelectedCategoryId(category.id)}
                  >
                    <strong>{category.name}</strong>
                    <small>
                      {category.items.length} producto{category.items.length === 1 ? "" : "s"} ·{" "}
                      {category.isActive ? "Visible" : "Oculta"}
                    </small>
                  </button>
                ))}
              </div>
              <div className={publishStyles.publishSidebarFooter}>
                <button type="button" className="btn-primary btn-pill" onClick={openCreateCategory}>
                  Nueva sección
                </button>
                {currentCategory && (
                  <button
                    type="button"
                    className="btn-ghost btn-pill"
                    onClick={() => openEditCategory(currentCategory)}
                  >
                    Editar sección
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
        <div className={publishStyles.publishContent}>
          <div className={publishStyles.publishToolbar}>
            <div>
              <h2>Catálogo</h2>
              <p className={publishStyles.publishHelper}>
                Replicamos el diseño público para que veas cómo quedan tus productos antes de publicarlos.
              </p>
            </div>
            <div className={publishStyles.publishToolbarActions}>
              <button
                type="button"
                className="btn-primary btn-pill"
                onClick={openCreateItem}
                disabled={menuCategories.length === 0}
              >
                Nuevo producto
              </button>
            </div>
          </div>
          {menuFeedback && (
            <div
              className={`${publishStyles.publishFeedback} ${
                menuFeedback.kind === "success"
                  ? publishStyles.publishFeedbackSuccess
                  : publishStyles.publishFeedbackError
              }`}
            >
              {menuFeedback.message}
            </div>
          )}
          {menuError && (
            <div className={`${publishStyles.publishFeedback} ${publishStyles.publishFeedbackError}`}>
              {menuError}
            </div>
          )}
          {menuLoading && !menuInitialized ? (
            itemsSkeleton
          ) : !currentCategory ? (
            <div className={publishStyles.publishEmpty}>
              <p>No hay productos publicados todavía.</p>
              <button
                type="button"
                className="btn-primary btn-pill"
                onClick={openCreateCategory}
              >
                Crear primera sección
              </button>
            </div>
          ) : (
            <>
              <div className={publishStyles.publishSummary}>
                <span>
                  <strong>{visibleCount}</strong> productos visibles
                </span>
                <span>
                  <strong>{totalCount}</strong> productos totales en esta sección
                </span>
                <span>Orden: {currentCategory.sortOrder ?? 0}</span>
              </div>
              {menuRefreshing ? (
                itemsSkeleton
              ) : currentCategory.items.length === 0 ? (
                <div className={publishStyles.publishEmpty}>
                  <p>No hay productos en esta sección.</p>
                  <button type="button" className="btn-primary btn-pill" onClick={openCreateItem}>
                    Publicar primer producto
                  </button>
                </div>
              ) : (
                <div className={publishStyles.publishItemsGrid}>
                  {currentCategory.items.map((item) => {
                    const itemAudience = resolveAudience(item);
                    return (
                      <div key={item.id} className={publishStyles.publishCard}>
                      <div className={publishStyles.publishCardPreview}>{renderItemPreview(item)}</div>
                      <div className={publishStyles.publishCardMeta}>
                        <span>{item.isVisible ? "Visible en el menú" : "Oculto para clientes"}</span>
                        <span>Bloque: {MENU_SECTION_LABELS[resolveItemSection(item, menuCategories)]}</span>
                        {item.requiresSide && <span>Requiere que el cliente elija guarnición</span>}
                        {!item.isShareable && <span>Uso exclusivo (no compartible)</span>}
                        {itemAudience === "registered" && <span>Solo registrados</span>}
                        {itemAudience === "guest" && <span>Solo invitados</span>}
                        {item.options.length > 0 && (
                          <div className={publishStyles.publishCardOptions}>
                            <strong>Opciones:</strong>
                            {item.options.map((option) => (
                              <span key={`${item.id}-${option.label}`}>
                                {option.label}
                                {option.priceModifier != null && option.priceModifier > 0
                                  ? ` · +${formatCurrency(option.priceModifier)}`
                                  : ""}
                                {option.isDefault ? " · incluida" : ""}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={publishStyles.publishCardActions}>
                        <button
                          type="button"
                          className="chip-action chip-action--neutral"
                          onClick={() => openEditItem(item)}
                        >
                          Editar
                        </button>
                        <div className={publishStyles.publishOptionActions}>
                          <button
                            type="button"
                            className="chip-action chip-action--neutral"
                            onClick={() => handleToggleItemVisibility(item)}
                            disabled={itemActionLoading === item.id}
                          >
                            {itemActionLoading === item.id
                              ? "Guardando…"
                              : item.isVisible
                              ? "Ocultar"
                              : "Publicar"}
                          </button>
                          <button
                            type="button"
                            className="chip-action chip-action--danger"
                            onClick={() => handleRemoveItem(item)}
                            disabled={itemActionLoading === item.id}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {categoryModalOpen && (
        <div className="admin-modal" role="dialog" aria-modal="true">
          <div className="admin-modal__box">
            <header className="admin-modal__header">
              <div>
                <h3>{editingCategoryId ? "Editar sección" : "Nueva sección"}</h3>
                <p>Definí cómo se agrupan tus productos (combos, individuales, extras, etc.).</p>
              </div>
              <button
                type="button"
                className="admin-modal__close"
                aria-label="Cerrar"
                onClick={closeCategoryModal}
              >
                ×
              </button>
            </header>
            <form className="admin-modal__body" onSubmit={handleCategorySubmit}>
              <div className={publishStyles.publishForm}>
                <label>
                  <span>Nombre *</span>
                  <input
                    type="text"
                    value={categoryDraft.name}
                    onChange={(event) => setCategoryDraft((prev) => ({ ...prev, name: event.target.value }))}
                    required
                    maxLength={64}
                  />
                </label>
                <label>
                  <span>Descripción corta</span>
                  <textarea
                    value={categoryDraft.description}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, description: event.target.value }))
                    }
                    maxLength={160}
                  />
                </label>
                <label>
                  <span>Título destacado</span>
                  <input
                    type="text"
                    value={categoryDraft.heroTitle}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, heroTitle: event.target.value }))
                    }
                    maxLength={120}
                  />
                </label>
                <label>
                  <span>Subtítulo hero</span>
                  <textarea
                    value={categoryDraft.heroSubtitle}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, heroSubtitle: event.target.value }))
                    }
                    maxLength={200}
                  />
                </label>
                <label>
                  <span>Orden</span>
                  <input
                    type="number"
                    value={categoryDraft.sortOrder}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                    }
                  />
                </label>
                <label className="form-switch">
                  <input
                    type="checkbox"
                    checked={categoryDraft.isActive}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, isActive: event.target.checked }))
                    }
                  />
                  <span>Visible para clientes</span>
                </label>
              </div>
              <footer className="admin-modal__footer">
                <button type="button" className="btn-ghost btn-pill" onClick={closeCategoryModal}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary btn-pill" disabled={savingCategory}>
                  {savingCategory ? "Guardando…" : "Guardar sección"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {itemModalOpen && (
        <div className="admin-modal" role="dialog" aria-modal="true">
          <div className="admin-modal__box">
            <header className="admin-modal__header">
              <div>
                <h3>{editingItemId ? "Editar producto" : "Nuevo producto"}</h3>
                <p>
                  Cargá la información tal como querés que la vean los clientes en la web y en el checkout.
                </p>
              </div>
              <button type="button" className="admin-modal__close" aria-label="Cerrar" onClick={closeItemModal}>
                ×
              </button>
            </header>
            <form className="admin-modal__body" onSubmit={handleItemSubmit}>
              <div className={publishStyles.publishSection}>
                <header className={publishStyles.publishSectionHeading}>
                  <div>
                    <h4>Información base</h4>
                    <p>Elegí dónde se publica y definí los textos principales.</p>
                  </div>
                </header>
                <div className={publishStyles.publishFormGrid}>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Sección *</span>
                    </div>
                    <select
                      value={itemDraft.categoryId}
                      onChange={(event) => {
                        const nextCategoryId = event.target.value;
                        const nextCategory = menuCategories.find((category) => category.id === nextCategoryId) ?? null;
                        setItemDraft((prev) => ({
                          ...prev,
                          categoryId: nextCategoryId,
                          section: resolveMenuSection(nextCategory),
                        }));
                      }}
                      required
                    >
                      <option value="">Seleccioná una sección</option>
                      {menuCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Bloque del menú *</span>
                    </div>
                    <select
                      value={itemDraft.section}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, section: event.target.value as MenuSection }))
                      }
                      required
                    >
                      {MENU_SECTION_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <small className={publishStyles.publishFieldNote}>
                      Elegí dónde aparece en la web pública (carrusel de combos, individuales o extras).
                    </small>
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Título *</span>
                      <span
                        className={`${publishStyles.publishCounter} ${titleMetrics.isWarning ? publishStyles.publishCounterWarning : ""}`}
                      >
                        {titleMetrics.length}/{FIELD_LIMITS.title}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={itemDraft.name}
                      onChange={(event) => setItemDraft((prev) => ({ ...prev, name: event.target.value }))}
                      required
                      maxLength={FIELD_LIMITS.title}
                    />
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Nombre corto</span>
                      <span
                        className={`${publishStyles.publishCounter} ${shortNameMetrics.isWarning ? publishStyles.publishCounterWarning : ""}`}
                      >
                        {shortNameMetrics.length}/{FIELD_LIMITS.shortName}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={itemDraft.shortName}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, shortName: event.target.value }))
                      }
                      maxLength={FIELD_LIMITS.shortName}
                    />
                  </label>
                  <label className={`${publishStyles.publishField} ${publishStyles.publishFieldSpan}`}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Descripción</span>
                      <span
                        className={`${publishStyles.publishCounter} ${descriptionMetrics.isWarning ? publishStyles.publishCounterWarning : ""}`}
                      >
                        {descriptionMetrics.length}/{FIELD_LIMITS.description}
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={itemDraft.description}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, description: event.target.value }))
                      }
                      maxLength={FIELD_LIMITS.description}
                    />
                  </label>
                </div>
                <div className={publishStyles.publishAudienceGroup} role="radiogroup" aria-label="Audiencia">
                  {AUDIENCE_OPTIONS.map((option) => {
                    const isActive = itemDraft.audience === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`${publishStyles.publishAudienceOption} ${isActive ? publishStyles.publishAudienceOptionActive : ""}`}
                      >
                        <input
                          type="radio"
                          name="audience"
                          value={option.value}
                          checked={isActive}
                          onChange={() => setItemDraft((prev) => ({ ...prev, audience: option.value }))}
                        />
                        <div>
                          <strong>{option.label}</strong>
                          <small>{option.description}</small>
                          {option.helper && <em>{option.helper}</em>}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className={publishStyles.publishSection}>
                <header className={publishStyles.publishSectionHeading}>
                  <div>
                    <h4>Aspecto visual</h4>
                    <p>Sumá imagen y distintivos para destacar la card.</p>
                  </div>
                </header>
                <div className={publishStyles.publishFormGrid}>
                  <label className={`${publishStyles.publishField} ${publishStyles.publishFieldSpan}`}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Imagen (URL o archivo)</span>
                    </div>
                    <div className={publishStyles.publishImageControls}>
                      <input
                        type="text"
                        value={itemDraft.imageUrl}
                        onChange={(event) => {
                          const nextValue = event.target.value;
                          setItemDraft((prev) => ({ ...prev, imageUrl: nextValue }));
                          if (!nextValue) {
                            setImageInfo(null);
                            setImageError(null);
                          }
                        }}
                        placeholder="Pegá un enlace https:// o cargá una imagen"
                      />
                    <div className={publishStyles.publishImageActions}>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className={publishStyles.publishFileInput}
                        onChange={(event) => {
                          void handleImageFileChange(event.target.files?.[0] ?? null);
                          if (event.target) {
                            event.target.value = "";
                          }
                        }}
                      />
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className={publishStyles.publishFileInput}
                        onChange={(event) => {
                          void handleImageFileChange(event.target.files?.[0] ?? null);
                          if (event.target) {
                            event.target.value = "";
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn-secondary btn-pill"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={imageProcessing}
                      >
                        Subir archivo
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-pill"
                        onClick={() => cameraInputRef.current?.click()}
                        disabled={imageProcessing}
                      >
                        Usar cámara
                      </button>
                      {itemDraft.imageUrl && (
                        <button
                          type="button"
                          className="chip-action chip-action--neutral"
                          onClick={handleClearImage}
                          disabled={imageProcessing}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    {itemDraft.imageUrl && (
                      <div className={publishStyles.publishImagePreview}>
                        <img
                          src={itemDraft.imageUrl}
                          alt={itemDraft.name ? `Previsualización de ${itemDraft.name}` : "Previsualización"}
                        />
                      </div>
                    )}
                    {imageProcessing ? (
                      <small className={publishStyles.publishImageMeta}>Optimizando imagen…</small>
                    ) : imageError ? (
                      <small className={publishStyles.publishImageMetaError}>{imageError}</small>
                    ) : imageInfo ? (
                      <small className={publishStyles.publishImageMeta}>
                        {`${(imageInfo.original / 1024).toFixed(1)} KB original · ${(imageInfo.optimized / 1024).toFixed(1)} KB optimizada · ${imageInfo.dimensions}`}
                      </small>
                    ) : null}
                  </div>
                </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Badge / distintivo</span>
                      <span
                        className={`${publishStyles.publishCounter} ${badgeMetrics.isWarning ? publishStyles.publishCounterWarning : ""}`}
                      >
                        {badgeMetrics.length}/{FIELD_LIMITS.badge}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={itemDraft.badgeLabel}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, badgeLabel: event.target.value.toUpperCase() }))
                      }
                      maxLength={FIELD_LIMITS.badge}
                    />
                  </label>
                  <div className={publishStyles.publishToggleGrid}>
                    <label className="form-switch">
                      <input
                        type="checkbox"
                        checked={itemDraft.highlight}
                        onChange={(event) =>
                          setItemDraft((prev) => ({ ...prev, highlight: event.target.checked }))
                        }
                      />
                      <span>Destacar en el carrusel</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className={publishStyles.publishSection}>
                <header className={publishStyles.publishSectionHeading}>
                  <div>
                    <h4>Precios y reglas</h4>
                    <p>Definí los valores y qué acciones puede hacer el cliente.</p>
                  </div>
                </header>
                <div className={publishStyles.publishFormGrid}>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Precio base *</span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={itemDraft.basePrice}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, basePrice: event.target.value }))
                      }
                      required
                    />
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Precio tachado</span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={itemDraft.originalPrice}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, originalPrice: event.target.value }))
                      }
                    />
                    {pricingPreview && (
                      <small className={publishStyles.publishPricingHint}>
                        Ahorra {formatCurrency(pricingPreview.savings)} · {pricingPreview.percentage}%
                      </small>
                    )}
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Orden</span>
                    </div>
                    <input
                      type="number"
                      value={itemDraft.sortOrder}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, sortOrder: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className={publishStyles.publishToggleGrid}>
                  <label className="form-switch">
                    <input
                      type="checkbox"
                      checked={itemDraft.isVisible}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, isVisible: event.target.checked }))
                      }
                    />
                    <span>Visible para clientes</span>
                  </label>
                  <label className="form-switch">
                    <input
                      type="checkbox"
                      checked={itemDraft.requiresSide}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, requiresSide: event.target.checked }))
                      }
                    />
                    <span>Requiere guarnición</span>
                  </label>
                  <label className="form-switch">
                    <input
                      type="checkbox"
                      checked={itemDraft.isShareable}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, isShareable: event.target.checked }))
                      }
                    />
                    <span>Se puede compartir</span>
                  </label>
                </div>
              </div>

              <div className={publishStyles.publishSection}>
                <header className={publishStyles.publishSectionHeadingRow}>
                  <div>
                    <h4>Opciones / Guarniciones</h4>
                    <p>Opcional: agregá extras o alternativas y definí precios diferenciales.</p>
                  </div>
                  <button type="button" className="chip-action chip-action--neutral" onClick={addOptionRow}>
                    Agregar opción
                  </button>
                </header>
                {itemDraft.options.length === 0 ? (
                  <p className={publishStyles.publishOptionEmpty}>
                    No agregaste opciones. Podés sumarlas cuando quieras.
                  </p>
                ) : (
                  <div className={publishStyles.publishOptionList}>
                    {itemDraft.options.map((option, index) => (
                      <div key={`option-${index}`} className={publishStyles.publishOptionRow}>
                        <div className={publishStyles.publishOptionField}>
                          <input
                            type="text"
                            placeholder="Nombre de la opción"
                            value={option.label}
                            onChange={(event) => updateOptionField(index, "label", event.target.value)}
                            maxLength={FIELD_LIMITS.optionLabel}
                          />
                          <span className={publishStyles.publishOptionCounter}>
                            {option.label.length}/{FIELD_LIMITS.optionLabel}
                          </span>
                        </div>
                        <div className={publishStyles.publishOptionField}>
                          <input
                            type="text"
                            placeholder="Descripción"
                            value={option.description}
                            onChange={(event) => updateOptionField(index, "description", event.target.value)}
                            maxLength={FIELD_LIMITS.optionDescription}
                          />
                          <span className={publishStyles.publishOptionCounter}>
                            {option.description.length}/{FIELD_LIMITS.optionDescription}
                          </span>
                        </div>
                        <input
                          type="number"
                          placeholder="+$"
                          value={option.priceModifier}
                          onChange={(event) => updateOptionField(index, "priceModifier", event.target.value)}
                        />
                        <div className={publishStyles.publishOptionActions}>
                          <label className="form-switch">
                            <input
                              type="checkbox"
                              checked={option.isDefault}
                              onChange={(event) => updateOptionField(index, "isDefault", event.target.checked)}
                            />
                            <span>Default</span>
                          </label>
                          <button
                            type="button"
                            className="chip-action chip-action--danger"
                            onClick={() => removeOptionRow(index)}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <footer className="admin-modal__footer">
                <button type="button" className="btn-ghost btn-pill" onClick={closeItemModal}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary btn-pill" disabled={savingItem}>
                  {savingItem ? "Guardando…" : "Guardar producto"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
