import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Edit3, Eye, EyeOff, Trash2 } from "lucide-react";
import { api, type ApiMenuCategory, type ApiMenuItem } from "utils/api";
import { formatCurrency } from "utils/orders";
import publishStyles from "../../pages/admin/AdminPublish.module.css";
import { Skeleton, SkeletonText } from "components/ui/Skeleton";
import type { Audience } from "utils/constants";
import { uploadDesignAssetToSupabase } from "utils/supabaseStorage";
import { useAuth } from "hooks/useAuth";
import {
  buildPublishPayload,
  emitPublishStatusUpdate,
  getLatestMenuUpdate,
  type PublishLogEntry,
  type PublishMetaState,
} from "utils/publishStatus";

const MENU_SLUG_DATALIST_ID = "menu-product-slugs";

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

const AUDIENCE_OPTIONS: Array<{
  value: Audience;
  label: string;
  description: string;
  helper?: string;
}> = [
  {
    value: "all",
    label: "Todos los clientes",
    description: "El producto aparece para invitados y registrados en la carta y el checkout.",
  },
  {
    value: "registered",
    label: "Solo registrados",
    description: "Los invitados lo ven bloqueado hasta iniciar sesión.",
    helper: "Ideal para combos exclusivos o beneficios premium.",
  },
  {
    value: "guest",
    label: "Solo invitados",
    description: "Visible únicamente antes de iniciar sesión. Útil como bienvenida o promoción inicial.",
  },
];

type MenuVariant = "combos" | "individuales" | "extras" | "generic";

const MENU_VARIANT_LABELS: Record<MenuVariant, string> = {
  combos: "Combos",
  individuales: "Individuales",
  extras: "Extras / Toppings",
  generic: "Sección",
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

const createEmptyItemDraft = (categoryId: string): MenuItemFormState => ({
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

const hydrateItemDraft = (item: ApiMenuItem): MenuItemFormState => {
  const rawMetadata =
    typeof item.metadata === "object" && item.metadata !== null
      ? { ...(item.metadata as Record<string, unknown>) }
      : {};

  if ("section" in rawMetadata) delete rawMetadata.section;
  if ("audience" in rawMetadata) delete rawMetadata.audience;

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

const resolveCategoryKind = (category: ApiMenuCategory | null | undefined): MenuVariant => {
  const slug = category?.slug?.toLowerCase() ?? "";
  const name = category?.name?.toLowerCase() ?? "";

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

const resolveItemVariant = (item: ApiMenuItem, categories: ApiMenuCategory[]): MenuVariant => {
  const rawMetadata = (item.metadata ?? {}) as Record<string, unknown>;
  const metadataSection =
    typeof rawMetadata["section"] === "string" ? (rawMetadata["section"] as string).toLowerCase() : null;

  if (metadataSection === "extras" || metadataSection === "toppings") return "extras";
  if (metadataSection === "individuales") return "individuales";
  if (metadataSection === "combos") return "combos";

  const category = categories.find((candidate) => candidate.id === item.categoryId) ?? null;
  return resolveCategoryKind(category);
};

const resolveMenuSection = (category: ApiMenuCategory | null | undefined): MenuVariant => {
  if (!category) {
    return "generic";
  }
  return resolveCategoryKind(category);
};

const resolveDesignTargetForCategory = (category: ApiMenuCategory | null | undefined): DesignBlockId | null => {
  if (!category) {
    return null;
  }
  const slug = normalizeText(category.slug);
  const name = normalizeText(category.name);
  if (DEAL_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword))) {
    return "deals";
  }
  if (COMBO_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword))) {
    return "menu-skeleton";
  }
  if (EXTRAS_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword))) {
    return "menu-extras";
  }
  return null;
};

const MAX_RAW_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_OPTIMIZED_IMAGE_SIZE = 65 * 1024; // ~65 KB
const MAX_BASE64_LENGTH = 96_000;
const MAX_IMAGE_DIMENSION = 1200;

const DESIGN_PAGES = [
  { id: "home", label: "Home" },
  { id: "menu", label: "Menú" },
] as const;

type DesignPageId = (typeof DESIGN_PAGES)[number]["id"];
type DesignBlockId =
  | "notice"
  | "carousel"
  | "news"
  | "deals"
  | "signup"
  | "zone"
  | "menu-hero"
  | "menu-skeleton"
  | "menu-extras";

const PAGE_LAYOUTS: Record<DesignPageId, DesignBlockId[]> = {
  home: ["notice", "carousel", "news", "deals", "signup", "zone"],
  menu: ["menu-hero", "menu-skeleton", "menu-extras"],
};

type BlockFieldId = "title" | "body" | "action";

type FieldKind = "text" | "textarea" | "price" | "image" | "badge";

type CollectionFieldDefinition = {
  id: string;
  label: string;
  kind: FieldKind;
  maxLength?: number;
  placeholder?: string;
};

type BlockFieldValues = Partial<Record<BlockFieldId, string>>;
type CollectionDefault = Record<string, string>;

type SingleBlockBlueprint = {
  id: DesignBlockId;
  page: DesignPageId;
  label: string;
  helper: string;
  kind: "single";
  fields: BlockFieldId[];
  defaults: BlockFieldValues;
};

type CollectionBlockBlueprint = {
  id: DesignBlockId;
  page: DesignPageId;
  label: string;
  helper: string;
  kind: "collection";
  itemLabel: string;
  minItems: number;
  maxItems: number;
  itemFields: CollectionFieldDefinition[];
  defaults: {
    meta?: BlockFieldValues;
    items: CollectionDefault[];
  };
  metaFields?: BlockFieldId[];
};

type BlockBlueprint = SingleBlockBlueprint | CollectionBlockBlueprint;

const DESIGN_BLOCKS: BlockBlueprint[] = [
  {
    id: "notice",
    page: "home",
    label: "Aviso combos",
    helper: "Marquesina superior con textos repetidos.",
    kind: "single",
    fields: ["title", "body"],
    defaults: {
      title: "TODOS NUESTROS COMBOS: ENTRADA · PRINCIPAL · POSTRE",
      body: "Texto en marquesina",
    },
  },
  {
    id: "carousel",
    page: "home",
    label: "Carrusel hero",
    helper: "Slider principal con imágenes destacadas.",
    kind: "collection",
    itemLabel: "Slide",
    minItems: 3,
    maxItems: 6,
    metaFields: ["title", "body"],
    defaults: {
      meta: {
        title: "Slider hero",
        body: "Imagen destacada con copy corto.",
      },
      items: [
        { headline: "Pedidos programados", subhead: "Reservá para la hora exacta", imageUrl: "" },
        { headline: "Beneficios exclusivos", subhead: "Descuentos para registrados", imageUrl: "" },
        { headline: "Delivery propio", subhead: "Zona noroeste sin demoras", imageUrl: "" },
      ],
    },
    itemFields: [
      { id: "imageUrl", label: "Imagen", kind: "image", placeholder: "https://..." },
      { id: "headline", label: "Titular", kind: "text", maxLength: 48 },
      { id: "subhead", label: "Descripción", kind: "textarea", maxLength: 160 },
    ],
  },
  {
    id: "news",
    page: "home",
    label: "Aviso envío",
    helper: "Tarjeta de envío gratis / información rápida.",
    kind: "single",
    fields: ["title", "body"],
    defaults: {
      title: "Envío gratis",
      body: "Compra mínima $15.000",
    },
  },
  {
    id: "deals",
    page: "home",
    label: "Ofertas destacadas",
    helper: "Grid de cuatro cards con precios y badges.",
    kind: "collection",
    itemLabel: "Tarjeta",
    minItems: 4,
    maxItems: 6,
    metaFields: ["title", "body", "action"],
    defaults: {
      meta: {
        title: "Ofertas",
        body: "4 cards en grilla",
        action: "Mostrar todas",
      },
      items: [
        {
          title: "Combo Familiar",
          description: "2x Pollo clásico + guarniciones",
          price: "25990",
          compareAtPrice: "29990",
          badge: "Nuevo",
          imageUrl: "",
          productSlug: "",
        },
        {
          title: "Medio pollo + papas",
          description: "Ideal para 2 personas",
          price: "12990",
          compareAtPrice: "14990",
          badge: "Popular",
          imageUrl: "",
          productSlug: "",
        },
        {
          title: "Alitas crispy",
          description: "12 unidades con dip",
          price: "10990",
          compareAtPrice: "13990",
          badge: "",
          imageUrl: "",
          productSlug: "",
        },
        {
          title: "Sandwich XL",
          description: "Pechuga + aderezos caseros",
          price: "8990",
          compareAtPrice: "11990",
          badge: "Promo",
          imageUrl: "",
          productSlug: "",
        },
      ],
    },
    itemFields: [
      { id: "imageUrl", label: "Imagen", kind: "image", placeholder: "https://..." },
      { id: "title", label: "Título del producto", kind: "text", maxLength: 40 },
      { id: "description", label: "Descripción corta", kind: "textarea", maxLength: 120 },
      { id: "price", label: "Precio", kind: "price" },
      { id: "compareAtPrice", label: "Precio anterior (tachado)", kind: "price" },
      { id: "badge", label: "Etiqueta / badge", kind: "badge", maxLength: FIELD_LIMITS.badge },
      {
        id: "productSlug",
        label: "Slug del producto (opcional)",
        kind: "text",
        maxLength: 64,
        placeholder: "combo-familiar",
      },
    ],
  },
  {
    id: "signup",
    page: "home",
    label: "CTA registro",
    helper: "Tarjeta azul para incentivar el login.",
    kind: "single",
    fields: ["title", "action"],
    defaults: {
      title: "¡Creá una cuenta y obtené beneficios exclusivos!",
      action: "Crear cuenta",
    },
  },
  {
    id: "zone",
    page: "home",
    label: "Zona de reparto",
    helper: "Mapa + listado de barrios.",
    kind: "single",
    fields: ["title", "body"],
    defaults: {
      title: "Zona de reparto",
      body: "Mapa y listado de barrios",
    },
  },
  {
    id: "menu-hero",
    page: "menu",
    label: "Hero del menú",
    helper: "Bienvenida y CTA para iniciar pedido.",
    kind: "single",
    fields: ["title", "body"],
    defaults: {
      title: "Primer pedido en segundos",
      body: "CTA principal con botones de registro e invitado.",
    },
  },
  {
    id: "menu-skeleton",
    page: "menu",
    label: "Carrusel de combos",
    helper: "Cards principales del menú.",
    kind: "collection",
    itemLabel: "Combo",
    minItems: 3,
    maxItems: 6,
    metaFields: ["title", "body"],
    defaults: {
      meta: {
        title: "Slider de combos",
        body: "Cards grandes con precios y badges.",
      },
      items: [
        {
          title: "Combo Clásico",
          description: "1 pollo + 2 guarniciones",
          price: "18990",
          compareAtPrice: "21990",
          badge: "Top",
          imageUrl: "",
        },
        {
          title: "Combo Amigos",
          description: "Arte a medida",
          price: "34990",
          compareAtPrice: "38990",
          badge: "Nuevo",
          imageUrl: "",
        },
        {
          title: "Combo Light",
          description: "Pechuga grill + ensalada",
          price: "15990",
          compareAtPrice: "18990",
          badge: "",
          imageUrl: "",
        },
      ],
    },
    itemFields: [
      { id: "imageUrl", label: "Imagen", kind: "image", placeholder: "https://..." },
      { id: "title", label: "Título", kind: "text", maxLength: 40 },
      { id: "description", label: "Descripción", kind: "textarea", maxLength: 120 },
      { id: "price", label: "Precio", kind: "price" },
      { id: "compareAtPrice", label: "Precio anterior (tachado)", kind: "price" },
      { id: "badge", label: "Badge", kind: "badge", maxLength: FIELD_LIMITS.badge },
    ],
  },
  {
    id: "menu-extras",
    page: "menu",
    label: "Extras / toppings",
    helper: "Lista de extras compactos.",
    kind: "collection",
    itemLabel: "Extra",
    minItems: 3,
    maxItems: 8,
    metaFields: ["title"],
    defaults: {
      meta: {
        title: "Extras y toppings",
      },
      items: [
        { title: "Salsa BBQ ahumada", price: "1500" },
        { title: "Papas rústicas", price: "2800" },
        { title: "Ensalada fresca", price: "2500" },
      ],
    },
    itemFields: [
      { id: "title", label: "Nombre", kind: "text", maxLength: 32 },
      { id: "description", label: "Descripción (opcional)", kind: "textarea", maxLength: 120 },
      { id: "price", label: "Precio", kind: "price" },
    ],
  },
];

const BLOCK_BLUEPRINT_MAP = DESIGN_BLOCKS.reduce<Record<DesignBlockId, BlockBlueprint>>((acc, block) => {
  acc[block.id] = block;
  return acc;
}, {} as Record<DesignBlockId, BlockBlueprint>);

type DesignSingleBlockState = {
  kind: "single";
  values: BlockFieldValues;
};

type DesignCollectionItem = {
  id: string;
  values: Record<string, string>;
};

type DesignCollectionBlockState = {
  kind: "collection";
  items: DesignCollectionItem[];
  meta?: BlockFieldValues;
};

type DesignContentState = Record<DesignBlockId, DesignSingleBlockState | DesignCollectionBlockState>;

type StoredDesignSingleBlock = {
  kind: "single";
  values?: BlockFieldValues;
};

type StoredDesignCollectionItem = {
  id?: string;
  values?: Record<string, string>;
};

type StoredDesignCollectionBlock = {
  kind: "collection";
  meta?: BlockFieldValues;
  items?: StoredDesignCollectionItem[];
};

type StoredDesignBlock = StoredDesignSingleBlock | StoredDesignCollectionBlock;

type StoredDesignContent = Partial<Record<DesignBlockId, StoredDesignBlock>>;

const createDesignItemId = (() => {
  let counter = 0;
  return (prefix: string) => {
    counter += 1;
    return `${prefix}-${counter}`;
  };
})();

const createCollectionItem = (blueprint: CollectionBlockBlueprint, seed?: CollectionDefault): DesignCollectionItem => {
  const values = blueprint.itemFields.reduce<Record<string, string>>((acc, field) => {
    acc[field.id] = seed?.[field.id] ?? "";
    return acc;
  }, {});
  return {
    id: createDesignItemId(blueprint.id),
    values,
  };
};

const createDefaultDesignContent = (): DesignContentState => {
  const content = {} as DesignContentState;
  DESIGN_BLOCKS.forEach((block) => {
    if (block.kind === "single") {
      const values = block.fields.reduce<BlockFieldValues>((acc, fieldId) => {
        acc[fieldId] = block.defaults[fieldId] ?? "";
        return acc;
      }, {});
      content[block.id] = {
        kind: "single",
        values,
      };
      return;
    }

    const collectionContent: DesignCollectionBlockState = {
      kind: "collection",
      meta: block.metaFields
        ? block.metaFields.reduce<BlockFieldValues>((acc, fieldId) => {
            acc[fieldId] = block.defaults.meta?.[fieldId] ?? "";
            return acc;
          }, {})
        : undefined,
      items: block.defaults.items.map((seed) => createCollectionItem(block, seed)),
    };
    content[block.id] = collectionContent;
  });
  return content;
};

const DESIGN_STORAGE_KEY = "admin.designContent";

const DEAL_CATEGORY_KEYWORDS = ["oferta", "ofertas", "promo", "promoción", "promocion", "destacado", "destacadas"];
const COMBO_CATEGORY_KEYWORDS = ["combo", "combos", "principal", "familia", "menu", "menú"];
const EXTRAS_CATEGORY_KEYWORDS = ["extra", "extras", "topping", "toppings", "adicional", "adicionales", "salsa", "salsas"];

const normalizeText = (value?: string | null) => value?.toLowerCase().trim() ?? "";

const formatPriceField = (value?: number | string | null) => {
  if (value === null || value === undefined) {
    return "";
  }
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return "";
  }
  return Math.round(numeric).toString();
};

const pickDealsCategory = (categories: ApiMenuCategory[]): ApiMenuCategory | null => {
  if (!categories.length) {
    return null;
  }
  const ordered = [...categories].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const keywordMatch =
    ordered.find((category) => {
      const slug = normalizeText(category.slug);
      const name = normalizeText(category.name);
      return DEAL_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword));
    }) ?? null;
  if (keywordMatch && keywordMatch.items?.length) {
    return keywordMatch;
  }
  return ordered.find((category) => category.items?.length) ?? null;
};

const buildDealsBlockFromCategory = (
  category: ApiMenuCategory,
  blueprint: CollectionBlockBlueprint,
  currentMeta?: BlockFieldValues,
) => {
  const items = (category.items ?? [])
    .filter((item) => item.isVisible)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .slice(0, blueprint.maxItems)
    .map<DesignCollectionItem>((item) => ({
      id: `deal-${item.id}`,
      values: {
        imageUrl: item.imageUrl ?? "",
        title: clampText(item.name ?? "", FIELD_LIMITS.title),
        description: clampText(item.description ?? "", FIELD_LIMITS.description),
        price: formatPriceField(item.basePrice),
        compareAtPrice: formatPriceField(item.originalPrice),
        badge: clampText(item.badgeLabel ?? "", FIELD_LIMITS.badge),
        productSlug: item.slug ?? "",
      },
    }));

  if (items.length < blueprint.minItems) {
    return null;
  }

  const meta: BlockFieldValues = {
    title: category.heroTitle ?? category.name ?? currentMeta?.title ?? "Ofertas",
    body: category.heroSubtitle ?? category.description ?? currentMeta?.body ?? "",
    action: currentMeta?.action ?? "Ver todo",
  };

  return { meta, items };
};

const recordsEqual = (a?: BlockFieldValues, b?: BlockFieldValues) => {
  const aKeys = a ? Object.keys(a) : [];
  const bKeys = b ? Object.keys(b) : [];
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  return aKeys.every((key) => {
    const typedKey = key as BlockFieldId;
    return (a?.[typedKey] ?? "") === (b?.[typedKey] ?? "");
  });
};

const arraysEqual = (current: DesignCollectionItem[], next: DesignCollectionItem[]) => {
  if (current.length !== next.length) {
    return false;
  }
  return current.every((item, index) => {
    const candidate = next[index];
    if (!candidate) {
      return false;
    }
    if (item.id !== candidate.id) {
      return false;
    }
    const keys = new Set([...Object.keys(item.values), ...Object.keys(candidate.values)]);
    for (const key of keys) {
      if ((item.values[key] ?? "") !== (candidate.values[key] ?? "")) {
        return false;
      }
    }
    return true;
  });
};

const synchronizeDealsBlockWithCatalog = (
  state: DesignContentState,
  categories: ApiMenuCategory[],
): DesignContentState => {
  const block = BLOCK_BLUEPRINT_MAP.deals;
  if (!block || block.kind !== "collection") {
    return state;
  }
  const dealsState = state.deals;
  if (!dealsState || dealsState.kind !== "collection") {
    return state;
  }

  const hasLinkedItems = dealsState.items.some(
    (item) => item.values.productSlug && item.values.productSlug.trim().length > 0,
  );
  if (hasLinkedItems) {
    return state;
  }

  const category = pickDealsCategory(categories);
  if (!category) {
    return state;
  }

  const derived = buildDealsBlockFromCategory(category, block, dealsState.meta);
  if (!derived) {
    return state;
  }

  const sameMeta = recordsEqual(dealsState.meta, derived.meta);
  const sameItems = arraysEqual(dealsState.items, derived.items);
  if (sameMeta && sameItems) {
    return state;
  }

  return {
    ...state,
    deals: {
      kind: "collection",
      meta: derived.meta,
      items: derived.items,
    },
  };
};

const pickPrimaryCombosCategory = (categories: ApiMenuCategory[]): ApiMenuCategory | null => {
  if (!categories.length) {
    return null;
  }
  const ordered = [...categories]
    .filter((category) => category.items?.length)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (!ordered.length) {
    return null;
  }
  const keywordMatch =
    ordered.find((category) => {
      const slug = normalizeText(category.slug);
      const name = normalizeText(category.name);
      return COMBO_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword));
    }) ?? null;
  return keywordMatch ?? ordered[0];
};

const pickExtrasCategory = (categories: ApiMenuCategory[]): ApiMenuCategory | null => {
  const candidates = categories
    .filter((category) => category.items?.length)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return (
    candidates.find((category) => {
      const slug = normalizeText(category.slug);
      const name = normalizeText(category.name);
      return EXTRAS_CATEGORY_KEYWORDS.some((keyword) => slug.includes(keyword) || name.includes(keyword));
    }) ?? null
  );
};

const buildMenuCombosBlockFromCategory = (
  category: ApiMenuCategory,
  blueprint: CollectionBlockBlueprint,
  currentMeta?: BlockFieldValues,
) => {
  const items = (category.items ?? [])
    .filter((item) => item.isVisible)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .slice(0, blueprint.maxItems)
    .map<DesignCollectionItem>((item) => ({
      id: `combo-${item.id}`,
      values: {
        imageUrl: item.imageUrl ?? "",
        title: clampText(item.name ?? "", FIELD_LIMITS.title),
        description: clampText(item.description ?? "", FIELD_LIMITS.description),
        price: formatPriceField(item.basePrice),
        compareAtPrice: formatPriceField(item.originalPrice),
        badge: clampText(item.badgeLabel ?? "", FIELD_LIMITS.badge),
      },
    }));

  if (items.length < blueprint.minItems) {
    return null;
  }

  const meta: BlockFieldValues = {
    title: category.heroTitle ?? category.name ?? currentMeta?.title ?? "Combos destacados",
    body: category.heroSubtitle ?? category.description ?? currentMeta?.body ?? "Elegí tu combo favorito",
  };

  return { meta, items };
};

const buildMenuExtrasBlockFromCategory = (
  category: ApiMenuCategory,
  blueprint: CollectionBlockBlueprint,
  currentMeta?: BlockFieldValues,
) => {
  const items = (category.items ?? [])
    .filter((item) => item.isVisible)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .slice(0, blueprint.maxItems)
    .map<DesignCollectionItem>((item) => ({
      id: `extra-${item.id}`,
      values: {
        title: clampText(item.name ?? "", FIELD_LIMITS.title),
        description: clampText(item.description ?? "", FIELD_LIMITS.description),
        price: formatPriceField(item.basePrice),
      },
    }));

  if (items.length < blueprint.minItems) {
    return null;
  }

  const meta: BlockFieldValues = {
    title: currentMeta?.title ?? category.heroTitle ?? category.name ?? "Extras y toppings",
  };

  return { meta, items };
};

const synchronizeMenuCombosBlockWithCatalog = (
  state: DesignContentState,
  categories: ApiMenuCategory[],
): DesignContentState => {
  const block = BLOCK_BLUEPRINT_MAP["menu-skeleton"];
  const combosState = state["menu-skeleton"];
  if (!block || block.kind !== "collection" || !combosState || combosState.kind !== "collection") {
    return state;
  }
  const category = pickPrimaryCombosCategory(categories);
  if (!category) {
    return state;
  }
  const derived = buildMenuCombosBlockFromCategory(category, block, combosState.meta);
  if (!derived) {
    return state;
  }
  const sameMeta = recordsEqual(combosState.meta, derived.meta);
  const sameItems = arraysEqual(combosState.items, derived.items);
  if (sameMeta && sameItems) {
    return state;
  }
  return {
    ...state,
    "menu-skeleton": {
      kind: "collection",
      meta: derived.meta,
      items: derived.items,
    },
  };
};

const synchronizeMenuExtrasBlockWithCatalog = (
  state: DesignContentState,
  categories: ApiMenuCategory[],
): DesignContentState => {
  const block = BLOCK_BLUEPRINT_MAP["menu-extras"];
  const extrasState = state["menu-extras"];
  if (!block || block.kind !== "collection" || !extrasState || extrasState.kind !== "collection") {
    return state;
  }
  const category = pickExtrasCategory(categories);
  if (!category) {
    return state;
  }
  const derived = buildMenuExtrasBlockFromCategory(category, block, extrasState.meta);
  if (!derived) {
    return state;
  }
  const sameMeta = recordsEqual(extrasState.meta, derived.meta);
  const sameItems = arraysEqual(extrasState.items, derived.items);
  if (sameMeta && sameItems) {
    return state;
  }
  return {
    ...state,
    "menu-extras": {
      kind: "collection",
      meta: derived.meta,
      items: derived.items,
    },
  };
};

const synchronizeDesignWithCatalog = (state: DesignContentState, categories: ApiMenuCategory[]) => {
  const afterDeals = synchronizeDealsBlockWithCatalog(state, categories);
  const afterCombos = synchronizeMenuCombosBlockWithCatalog(afterDeals, categories);
  return synchronizeMenuExtrasBlockWithCatalog(afterCombos, categories);
};

const sanitizeSingleState = (block: SingleBlockBlueprint, stored?: StoredDesignContent[keyof StoredDesignContent]): DesignSingleBlockState => {
  const baseValues = block.fields.reduce<BlockFieldValues>((acc, fieldId) => {
    acc[fieldId] = block.defaults[fieldId] ?? "";
    return acc;
  }, {});

  if (stored?.kind === "single" && stored.values) {
    block.fields.forEach((fieldId) => {
      if (typeof stored.values?.[fieldId] === "string") {
        baseValues[fieldId] = stored.values[fieldId];
      }
    });
  }

  return { kind: "single", values: baseValues };
};

const sanitizeCollectionState = (
  block: CollectionBlockBlueprint,
  stored?: StoredDesignContent[keyof StoredDesignContent],
): DesignCollectionBlockState => {
  const metaValues = block.metaFields
    ? block.metaFields.reduce<BlockFieldValues>((acc, fieldId) => {
        acc[fieldId] = block.defaults.meta?.[fieldId] ?? "";
        return acc;
      }, {})
    : undefined;

  if (metaValues && stored?.kind === "collection" && stored.meta) {
    block.metaFields?.forEach((fieldId) => {
      if (typeof stored.meta?.[fieldId] === "string") {
        metaValues[fieldId] = stored.meta[fieldId];
      }
    });
  }

  const buildItem = (seed?: CollectionDefault, storedItem?: StoredDesignCollectionItem): DesignCollectionItem => {
    const values = block.itemFields.reduce<Record<string, string>>((acc, field) => {
      acc[field.id] = seed?.[field.id] ?? "";
      return acc;
    }, {});

    if (storedItem?.values) {
      const storedValues = storedItem.values;
      block.itemFields.forEach((field) => {
        const raw = storedValues[field.id];
        if (typeof raw === "string") {
          values[field.id] = raw;
        }
      });
    }

    return {
      id: typeof storedItem?.id === "string" ? storedItem.id : createDesignItemId(block.id),
      values,
    };
  };

  const items: DesignCollectionItem[] = [];

  if (stored?.kind === "collection" && Array.isArray(stored.items) && stored.items.length) {
    stored.items.forEach((item) => {
      if (item && typeof item === "object" && item.values) {
        items.push(buildItem(undefined, item));
      }
    });
  }

  if (!items.length) {
    block.defaults.items.forEach((seed) => items.push(buildItem(seed)));
  }

  return {
    kind: "collection",
    meta: metaValues,
    items,
  };
};

const hydrateDesignContent = (stored?: StoredDesignContent | null): DesignContentState => {
  const content = createDefaultDesignContent();
  DESIGN_BLOCKS.forEach((block) => {
    const storedBlock = stored?.[block.id];
    if (block.kind === "single") {
      content[block.id] = sanitizeSingleState(block, storedBlock);
    } else {
      content[block.id] = sanitizeCollectionState(block, storedBlock);
    }
  });
  return content;
};

const readStoredDesignContent = (): StoredDesignContent | null => {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(DESIGN_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as StoredDesignContent;
    return parsed;
  } catch (error) {
    console.warn("No pudimos leer el diseño almacenado localmente.", error);
    return null;
  }
};

const serializeDesignContent = (state: DesignContentState): StoredDesignContent =>
  Object.entries(state).reduce<StoredDesignContent>((acc, [blockId, value]) => {
    if (!value) {
      return acc;
    }
    if (value.kind === "single") {
      acc[blockId as DesignBlockId] = {
        kind: "single",
        values: { ...value.values },
      };
    } else {
      acc[blockId as DesignBlockId] = {
        kind: "collection",
        meta: value.meta ? { ...value.meta } : undefined,
        items: value.items.map((item) => ({
          id: item.id,
          values: { ...item.values },
        })),
      };
    }
    return acc;
  }, {} as StoredDesignContent);

const persistDesignContent = (state: DesignContentState) => {
  if (typeof window === "undefined") {
    return;
  }
  const payload = serializeDesignContent(state);

  try {
    window.localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(payload));
  } catch (error) {
    console.warn("No pudimos persistir el contenido del constructor visual.", error);
  }
};

type SingleEditorState = {
  mode: "single";
  scope: "block" | "collection-meta";
  blockId: DesignBlockId;
  fieldIds: BlockFieldId[];
  values: BlockFieldValues;
};

type CollectionItemEditorState = {
  mode: "collection-item";
  blockId: DesignBlockId;
  itemId: string;
  values: Record<string, string>;
};

type BlockEditorState = SingleEditorState | CollectionItemEditorState;

const BLOCK_CLASS_MAP: Record<DesignBlockId, string> = {
  notice: publishStyles.designPreviewBlockNotice,
  carousel: publishStyles.designPreviewBlockCarousel,
  news: publishStyles.designPreviewBlockNews,
  deals: publishStyles.designPreviewBlockDeals,
  signup: publishStyles.designPreviewBlockSignup,
  zone: publishStyles.designPreviewBlockZone,
  "menu-hero": publishStyles.designPreviewBlockMenuHero,
  "menu-skeleton": publishStyles.designPreviewBlockMenuSlider,
  "menu-extras": publishStyles.designPreviewBlockMenuExtras,
};

const FIELD_LABELS: Record<BlockFieldId, string> = {
  title: "Título principal",
  body: "Descripción",
  action: "Texto del botón",
};

const BLOCK_FIELD_LIMITS: Record<BlockFieldId, number> = {
  title: FIELD_LIMITS.title,
  body: FIELD_LIMITS.description,
  action: FIELD_LIMITS.shortName,
};

const formatPreviewPrice = (value: string | undefined) => {
  if (!value) return "$—";
  const numeric = Number(value);
  if (Number.isNaN(numeric)) {
    return `$${value}`;
  }
  return `$${numeric.toLocaleString("es-AR")}`;
};

const parsePriceValue = (value: string | undefined) => {
  if (!value) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const getDiscountPercent = (current: number | null, original: number | null) => {
  if (!current || !original || original <= current) {
    return null;
  }
  return Math.round(((original - current) / original) * 100);
};

const DesignPreviewPhone = ({
  page,
  activeBlock,
  selectedItemId,
  content,
  onSelect,
  onEditBlock,
  onEditItem,
  onAddItem,
  onRemoveItem,
}: {
  page: DesignPageId;
  activeBlock: DesignBlockId;
  selectedItemId: string | null;
  content: DesignContentState;
  onSelect: (block: DesignBlockId) => void;
  onEditBlock: (block: DesignBlockId) => void;
  onEditItem: (block: DesignBlockId, itemId: string) => void;
  onAddItem: (block: DesignBlockId) => void;
  onRemoveItem: (block: DesignBlockId, itemId: string) => void;
}) => {
  const blocks = PAGE_LAYOUTS[page];

  const renderSingleBlock = (blockContent: DesignSingleBlockState, fields: BlockFieldId[]) => (
    <div className={publishStyles.designPreviewSingle}>
      {fields.includes("title") && (
        <strong>{blockContent.values.title?.trim() || "Título pendiente"}</strong>
      )}
      {fields.includes("body") && blockContent.values.body && (
        <p>{blockContent.values.body}</p>
      )}
      {fields.includes("action") && blockContent.values.action && (
        <span className={publishStyles.designPreviewAction}>{blockContent.values.action}</span>
      )}
    </div>
  );

  const renderCollectionMeta = (meta?: BlockFieldValues) => {
    if (!meta) return null;
    return (
      <header className={publishStyles.designPreviewCollectionMeta}>
        {meta.title && <strong>{meta.title}</strong>}
        {meta.body && <span>{meta.body}</span>}
        {meta.action && <span className={publishStyles.designPreviewMetaAction}>{meta.action}</span>}
      </header>
    );
  };

  const renderCarousel = (blockId: DesignBlockId, blueprint: CollectionBlockBlueprint, blockContent: DesignCollectionBlockState) => (
    <>
      {renderCollectionMeta(blockContent.meta)}
      <div className={publishStyles.designPreviewCarouselTrack}>
        {blockContent.items.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={`${publishStyles.designPreviewCarouselSlide}${
              selectedItemId === item.id && activeBlock === blockId ? ` ${publishStyles.designPreviewItemActive}` : ""
            }`}
            onClick={(event) => {
              event.stopPropagation();
              onEditItem(blockId, item.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onEditItem(blockId, item.id);
              }
            }}
          >
            {item.values.imageUrl ? (
              <span className={publishStyles.designPreviewCarouselImage} style={{ backgroundImage: `url(${item.values.imageUrl})` }} />
            ) : (
              <span className={publishStyles.designPreviewImagePlaceholder}>Img</span>
            )}
            <strong>{item.values.headline || "Título"}</strong>
            <small>{item.values.subhead || "Descripción"}</small>
            <button
              type="button"
              className={publishStyles.designPreviewItemRemove}
              aria-label="Eliminar slide"
              onClick={(event) => {
                event.stopPropagation();
                onRemoveItem(blockId, item.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {blockContent.items.length < blueprint.maxItems && (
          <button
            type="button"
            className={publishStyles.designPreviewAddButton}
            aria-label={`Agregar ${blueprint.itemLabel}`}
            onClick={(event) => {
              event.stopPropagation();
              onAddItem(blockId);
            }}
          >
            +
          </button>
        )}
      </div>
    </>
  );

  const renderDealsGrid = (blockId: DesignBlockId, blueprint: CollectionBlockBlueprint, blockContent: DesignCollectionBlockState) => (
    <>
      {renderCollectionMeta(blockContent.meta)}
      <div className={publishStyles.designPreviewDealsGrid}>
        {blockContent.items.map((item) => (
          <div
            key={item.id}
            className={`${publishStyles.designPreviewDealCard}${
              selectedItemId === item.id && activeBlock === blockId ? ` ${publishStyles.designPreviewItemActive}` : ""
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              className={publishStyles.designPreviewCardButton}
              onClick={(event) => {
                event.stopPropagation();
                onEditItem(blockId, item.id);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onEditItem(blockId, item.id);
                }
              }}
            >
              {item.values.imageUrl ? (
                <span className={publishStyles.designPreviewDealImage} style={{ backgroundImage: `url(${item.values.imageUrl})` }} />
              ) : (
                <span className={publishStyles.designPreviewImagePlaceholder}>Img</span>
              )}
              <strong>{item.values.title || "Producto"}</strong>
              <p>{item.values.description || "Descripción del producto"}</p>
              <div className={publishStyles.designPreviewPriceRow}>
                {parsePriceValue(item.values.compareAtPrice) &&
                  parsePriceValue(item.values.price) &&
                  parsePriceValue(item.values.compareAtPrice)! > parsePriceValue(item.values.price)! && (
                    <span className={publishStyles.designPreviewPriceOriginal}>
                      {formatPreviewPrice(item.values.compareAtPrice)}
                    </span>
                  )}
                <span className={publishStyles.designPreviewDealPrice}>{formatPreviewPrice(item.values.price)}</span>
                {(() => {
                  const current = parsePriceValue(item.values.price);
                  const original = parsePriceValue(item.values.compareAtPrice);
                  const discountPercent = getDiscountPercent(current, original);
                  if (!discountPercent) {
                    return null;
                  }
                  return <span className={publishStyles.designPreviewDiscountChip}>{discountPercent}% OFF</span>;
                })()}
              </div>
              {item.values.badge && <span className={publishStyles.designPreviewBadge}>{item.values.badge}</span>}
            </div>
            <button
              type="button"
              className={publishStyles.designPreviewItemRemove}
              aria-label="Eliminar tarjeta"
              onClick={(event) => {
                event.stopPropagation();
                onRemoveItem(blockId, item.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {blockContent.items.length < blueprint.maxItems && (
          <button
            type="button"
            className={`${publishStyles.designPreviewDealCard} ${publishStyles.designPreviewAddCard}`}
            onClick={(event) => {
              event.stopPropagation();
              onAddItem(blockId);
            }}
          >
            <span>+ Agregar {blueprint.itemLabel}</span>
          </button>
        )}
      </div>
    </>
  );

  const renderMenuCombos = (blockId: DesignBlockId, blueprint: CollectionBlockBlueprint, blockContent: DesignCollectionBlockState) => (
    <>
      {renderCollectionMeta(blockContent.meta)}
      <div className={publishStyles.designPreviewMenuSlider}>
        {blockContent.items.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={`${publishStyles.designPreviewMenuSlide}${
              selectedItemId === item.id && activeBlock === blockId ? ` ${publishStyles.designPreviewItemActive}` : ""
            }`}
            onClick={(event) => {
              event.stopPropagation();
              onEditItem(blockId, item.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onEditItem(blockId, item.id);
              }
            }}
          >
            {item.values.imageUrl ? (
              <span className={publishStyles.designPreviewMenuImage} style={{ backgroundImage: `url(${item.values.imageUrl})` }} />
            ) : (
              <span className={publishStyles.designPreviewImagePlaceholder}>Img</span>
            )}
            <strong>{item.values.title || "Combo"}</strong>
            <p>{item.values.description || "Descripción del combo"}</p>
            <div className={publishStyles.designPreviewMenuPriceRow}>
              {parsePriceValue(item.values.compareAtPrice) &&
                parsePriceValue(item.values.price) &&
                parsePriceValue(item.values.compareAtPrice)! > parsePriceValue(item.values.price)! && (
                  <span className={publishStyles.designPreviewPriceOriginal}>
                    {formatPreviewPrice(item.values.compareAtPrice)}
                  </span>
                )}
              <span className={publishStyles.designPreviewMenuPrice}>{formatPreviewPrice(item.values.price)}</span>
              {(() => {
                const current = parsePriceValue(item.values.price);
                const original = parsePriceValue(item.values.compareAtPrice);
                const discountPercent = getDiscountPercent(current, original);
                if (!discountPercent) {
                  return null;
                }
                return <span className={publishStyles.designPreviewDiscountChip}>{discountPercent}% OFF</span>;
              })()}
              {item.values.badge && <span className={publishStyles.designPreviewBadge}>{item.values.badge}</span>}
            </div>
            <button
              type="button"
              className={publishStyles.designPreviewItemRemove}
              aria-label="Eliminar combo"
              onClick={(event) => {
                event.stopPropagation();
                onRemoveItem(blockId, item.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {blockContent.items.length < blueprint.maxItems && (
          <button
            type="button"
            className={publishStyles.designPreviewAddButton}
            onClick={(event) => {
              event.stopPropagation();
              onAddItem(blockId);
            }}
          >
            +
          </button>
        )}
      </div>
    </>
  );

  const renderExtrasList = (blockId: DesignBlockId, blueprint: CollectionBlockBlueprint, blockContent: DesignCollectionBlockState) => (
    <>
      {renderCollectionMeta(blockContent.meta)}
      <div className={publishStyles.designPreviewExtrasGrid}>
        {blockContent.items.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className={`${publishStyles.designPreviewExtrasCard}${
              selectedItemId === item.id && activeBlock === blockId ? ` ${publishStyles.designPreviewItemActive}` : ""
            }`}
            onClick={(event) => {
              event.stopPropagation();
              onEditItem(blockId, item.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onEditItem(blockId, item.id);
              }
            }}
          >
            <span className={publishStyles.designPreviewExtrasThumb} aria-hidden>
              {item.values.imageUrl ? (
                <span style={{ backgroundImage: `url(${item.values.imageUrl})` }} />
              ) : (
                "Img"
              )}
            </span>
            <strong>{item.values.title || "Extra"}</strong>
            {item.values.description && <p>{item.values.description}</p>}
            <div className={publishStyles.designPreviewExtrasPriceRow}>
              <span className={publishStyles.designPreviewExtrasPrice}>{formatPreviewPrice(item.values.price)}</span>
              <span className={publishStyles.designPreviewExtrasButton}>Agregar</span>
            </div>
            <button
              type="button"
              className={publishStyles.designPreviewItemRemove}
              aria-label="Eliminar extra"
              onClick={(event) => {
                event.stopPropagation();
                onRemoveItem(blockId, item.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {blockContent.items.length < blueprint.maxItems && (
          <button
            type="button"
            className={`${publishStyles.designPreviewExtrasCard} ${publishStyles.designPreviewAddCard}`}
            onClick={(event) => {
              event.stopPropagation();
              onAddItem(blockId);
            }}
          >
            + {blueprint.itemLabel}
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className={publishStyles.designPreviewPhone}>
      <div className={publishStyles.designPreviewScreen}>
        {blocks.map((blockId) => {
          const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
          const blockContent = content[blockId];
          if (!blueprint || !blockContent) {
            return null;
          }

          const isActive = activeBlock === blockId;
          const className = `${publishStyles.designPreviewBlock} ${BLOCK_CLASS_MAP[blockId] ?? ""} ${
            isActive ? publishStyles.designPreviewBlockActive : ""
          }`;

          const handleClick = () => onSelect(blockId);

          const activateBlock = () => onSelect(blockId);
          return (
            <div
              key={blockId}
              role="button"
              tabIndex={0}
              className={className}
              onMouseDownCapture={activateBlock}
              onTouchStartCapture={activateBlock}
              onFocusCapture={activateBlock}
              onClick={handleClick}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  handleClick();
                }
              }}
              aria-label={`Seleccionar ${blueprint.label}`}
            >
              {blueprint.kind === "single" && blockContent.kind === "single"
                ? renderSingleBlock(blockContent, blueprint.fields)
                : null}

              {blueprint.kind === "collection" && blockContent.kind === "collection" && (
                <>
                  {blockId === "carousel" && renderCarousel(blockId, blueprint, blockContent)}
                  {blockId === "deals" && renderDealsGrid(blockId, blueprint, blockContent)}
                  {blockId === "menu-skeleton" && renderMenuCombos(blockId, blueprint, blockContent)}
                  {blockId === "menu-extras" && renderExtrasList(blockId, blueprint, blockContent)}
                </>
              )}

              {blueprint.kind === "single" || blueprint.metaFields ? (
                <button
                  type="button"
                  className={publishStyles.designPreviewEdit}
                  aria-label="Editar bloque"
                  onClick={(event) => {
                    event.stopPropagation();
                    onEditBlock(blockId);
                  }}
                >
                  <Edit3 size={12} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

type OptimizedImage = {
  dataUrl: string;
  optimizedBytes: number;
  width: number;
  height: number;
  quality: number;
  blob: Blob;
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
    throw new Error("La imagen sigue siendo muy pesada después de optimizarla.");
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
    blob,
  };
};

const formatBytes = (value: number) => {
  if (value < 1024) {
    return `${value.toFixed(0)} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

export function AdminPublishSection() {
  const { user } = useAuth();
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
  const [itemDraft, setItemDraft] = useState<MenuItemFormState>(createEmptyItemDraft(""));
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [itemActionLoading, setItemActionLoading] = useState<string | null>(null);
  const [categoryActionLoadingId, setCategoryActionLoadingId] = useState<string | null>(null);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageInfo, setImageInfo] = useState<{ original: number; optimized: number; dimensions: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedDesignBlock, setSelectedDesignBlock] = useState<DesignBlockId>("notice");
  const [selectedPage, setSelectedPage] = useState<DesignPageId>("home");
  const [selectedBlockItemId, setSelectedBlockItemId] = useState<string | null>(null);
  const [designContent, setDesignContent] = useState<DesignContentState>(() =>
    hydrateDesignContent(readStoredDesignContent() ?? null),
  );
  const [blockEditorState, setBlockEditorState] = useState<BlockEditorState | null>(null);
  const blockImageInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [blockImageUploadingField, setBlockImageUploadingField] = useState<string | null>(null);
  const [designFeedback, setDesignFeedback] = useState<string | null>(null);
  const [designContentReady, setDesignContentReady] = useState(false);
  const [designInitialLoading, setDesignInitialLoading] = useState(true);
  const [designLoadError, setDesignLoadError] = useState<string | null>(null);
  const [designPublishing, setDesignPublishing] = useState(false);
  const [designPublishError, setDesignPublishError] = useState<string | null>(null);
  const [designHasUnpublishedChanges, setDesignHasUnpublishedChanges] = useState(false);
  const [designMetadata, setDesignMetadata] = useState<{ updatedAt?: string | null; updatedBy?: string | null } | null>(
    null,
  );
  const [publishHistory, setPublishHistory] = useState<PublishLogEntry[]>([]);
  const [publishMeta, setPublishMeta] = useState<PublishMetaState>({});
  const [publishStatusLoading, setPublishStatusLoading] = useState(true);
  const [publishStatusError, setPublishStatusError] = useState<string | null>(null);
  const designContentRef = useRef(designContent);
  const designSectionRef = useRef<HTMLElement | null>(null);
  const designPublishedSnapshotRef = useRef<string | null>(null);
  const designDraftSnapshotRef = useRef<string | null>(null);
  const componentMountedRef = useRef(true);

  const titleMetrics = useMemo(() => getCharMetrics(itemDraft.name, FIELD_LIMITS.title), [itemDraft.name]);
  const descriptionMetrics = useMemo(() => getCharMetrics(itemDraft.description, FIELD_LIMITS.description), [itemDraft.description]);

  useEffect(() => {
    if (!menuFeedback) {
      return;
    }
    const timer = window.setTimeout(() => setMenuFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [menuFeedback]);

  useEffect(() => {
    if (!designFeedback) {
      return;
    }
    const timer = window.setTimeout(() => setDesignFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [designFeedback]);

  useEffect(() => {
    designContentRef.current = designContent;
  }, [designContent]);

  useEffect(() => {
    return () => {
      componentMountedRef.current = false;
    };
  }, []);


  useEffect(() => {
    const block = DESIGN_BLOCKS.find((entry) => entry.id === selectedDesignBlock);
    if (block && block.page !== selectedPage) {
      setSelectedPage(block.page as DesignPageId);
    }
  }, [selectedDesignBlock, selectedPage]);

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

  const updateDraftSnapshot = useCallback((state: DesignContentState) => {
    const snapshot = JSON.stringify(serializeDesignContent(state));
    designDraftSnapshotRef.current = snapshot;
    setDesignHasUnpublishedChanges(snapshot !== designPublishedSnapshotRef.current);
  }, []);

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
        setDesignContent((current) => synchronizeDesignWithCatalog(current, categories));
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

  const fetchDesignContent = useCallback(async () => {
    setDesignInitialLoading(true);
    try {
      const document = await api.design.getVisualContent();
      if (!componentMountedRef.current) {
        return;
      }
      if (document?.data && typeof document.data === "object") {
        const hydrated = hydrateDesignContent(document.data as StoredDesignContent);
        const serialized = JSON.stringify(serializeDesignContent(hydrated));
        setDesignContent(hydrated);
        persistDesignContent(hydrated);
        designPublishedSnapshotRef.current = serialized;
        designDraftSnapshotRef.current = serialized;
        setDesignHasUnpublishedChanges(false);
        setDesignMetadata({ updatedAt: document.updatedAt ?? null, updatedBy: document.updatedBy ?? null });
      } else {
        designPublishedSnapshotRef.current = null;
        setDesignMetadata(null);
      }
      setDesignLoadError(null);
      setDesignPublishError(null);
    } catch (error) {
      if (!componentMountedRef.current) {
        return;
      }
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos cargar el contenido del constructor.";
      setDesignLoadError(message);
    } finally {
      if (!componentMountedRef.current) {
        return;
      }
      setDesignInitialLoading(false);
      setDesignContentReady(true);
    }
  }, []);

  const handleReloadDesignContent = useCallback(() => {
    fetchDesignContent();
  }, [fetchDesignContent]);

  useEffect(() => {
    fetchDesignContent();
  }, [fetchDesignContent]);

useEffect(() => {
  if (!designContentReady) {
    return;
  }
  persistDesignContent(designContent);
  updateDraftSnapshot(designContent);
}, [designContent, designContentReady, updateDraftSnapshot]);

  useEffect(() => {
    let mounted = true;
    const loadStatus = async () => {
      try {
        setPublishStatusLoading(true);
        const status = await api.design.getPublishStatus();
        if (!mounted) {
          return;
        }
        setPublishHistory(status.history ?? []);
        setPublishMeta(status.meta ?? {});
        setPublishStatusError(null);
      } catch (error) {
        if (!mounted) {
          return;
        }
        console.error(error);
        setPublishStatusError("No pudimos cargar el historial de publicaciones.");
      } finally {
        if (mounted) {
          setPublishStatusLoading(false);
        }
      }
    };

    loadStatus().catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  const menuSlugLookup = useMemo(() => {
    const map = new Map<string, { label: string; isVisible: boolean }>();
    menuCategories.forEach((category) => {
      category.items.forEach((item) => {
        if (!item.slug) {
          return;
        }
        map.set(item.slug, {
          label: `${item.name} · ${category.name}`,
          isVisible: item.isVisible,
        });
      });
    });
    return map;
  }, [menuCategories]);

  const menuSlugOptions = useMemo(
    () => Array.from(menuSlugLookup.entries()).map(([slug, meta]) => ({ slug, ...meta })),
    [menuSlugLookup],
  );

  const latestMenuUpdate = useMemo(() => getLatestMenuUpdate(menuCategories), [menuCategories]);

  const publishedByLabel = useMemo(() => user?.displayName ?? user?.email ?? "Admin", [user?.displayName, user?.email]);

  const handlePublishDesign = useCallback(async () => {
    if (designPublishing || !designContentReady) {
      return;
    }
    try {
      setDesignPublishing(true);
      setDesignPublishError(null);
      const payload = serializeDesignContent(designContentRef.current);
      const document = await api.design.saveVisualContent({ data: payload });
      if (!componentMountedRef.current) {
        return;
      }
      const serialized = JSON.stringify(payload);
      designPublishedSnapshotRef.current = serialized;
      designDraftSnapshotRef.current = serialized;
      setDesignHasUnpublishedChanges(false);
      setDesignMetadata({
        updatedAt: document?.updatedAt ?? new Date().toISOString(),
        updatedBy: document?.updatedBy ?? publishedByLabel,
      });
      const effectiveMenuVersion = latestMenuUpdate ?? new Date().toISOString();
      const publishPayload = buildPublishPayload(menuCategories, latestMenuUpdate ?? effectiveMenuVersion);
      try {
        const status = await api.design.updatePublishStatus(publishPayload);
        setPublishHistory(status.history ?? []);
        setPublishMeta(status.meta ?? {});
        emitPublishStatusUpdate({ history: status.history ?? [], meta: status.meta ?? {} });
        setPublishStatusError(null);
      } catch (statusError) {
        console.error(statusError);
        setPublishStatusError("No pudimos registrar la publicación, pero el diseño se guardó.");
      }
      setDesignFeedback("Cambios publicados en la home.");
    } catch (error) {
      if (!componentMountedRef.current) {
        return;
      }
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos publicar los cambios.";
      setDesignPublishError(message);
    } finally {
      if (componentMountedRef.current) {
        setDesignPublishing(false);
      }
    }
  }, [designContentReady, designPublishing, latestMenuUpdate, menuCategories, publishedByLabel]);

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

  const lastPublishedLabel = useMemo(() => {
    if (!designMetadata?.updatedAt) {
      return "Aún no publicaste el home";
    }
    try {
      const formatter = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short" });
      return formatter.format(new Date(designMetadata.updatedAt));
    } catch (error) {
      console.warn("No pudimos formatear la fecha de publicación", error);
      return "Fecha no disponible";
    }
  }, [designMetadata]);

  const designStatusLabel = designPublishing
    ? "Publicando cambios…"
    : designHasUnpublishedChanges
    ? "Hay cambios sin publicar"
    : "Home sincronizada con el público";

  const lastMenuPublishVersion = publishMeta.lastMenuVersion ?? null;
  const menuChangesPending = useMemo(() => {
    if (!latestMenuUpdate) {
      return false;
    }
    if (!lastMenuPublishVersion) {
      return true;
    }
    const latest = Date.parse(latestMenuUpdate);
    const published = Date.parse(lastMenuPublishVersion);
    if (Number.isNaN(latest)) {
      return false;
    }
    if (Number.isNaN(published)) {
      return true;
    }
    return latest > published;
  }, [latestMenuUpdate, lastMenuPublishVersion]);

  const canPublishDesign = (designHasUnpublishedChanges || menuChangesPending) && !designPublishing && designContentReady;

  const globalPending = menuChangesPending || designHasUnpublishedChanges;
  const globalStatusLabel = designPublishing
    ? "Publicando…"
    : globalPending
    ? "Cambios pendientes"
    : "Publicado para clientes";
  const globalStatusHelper = designPublishing
    ? "Estamos sincronizando el home y el menú con el público."
    : globalPending
      ? "Guardá y publicá para que el sitio muestre los últimos cambios."
      : "El público está viendo la última versión publicada.";

  const publishStateClassName = `${publishStyles.designBuilderPublishState}${
    globalPending ? ` ${publishStyles.designBuilderPublishStatePending}` : ""
  }`;

  const publishButtonLabel = designPublishing
    ? "Publicando…"
    : globalPending
    ? "Publicar sitio"
    : "Publicado";

  const historyFormatter = useMemo(
    () => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }),
    [],
  );

  const formatHistoryDate = useCallback(
    (value: string) => {
      try {
        return historyFormatter.format(new Date(value));
      } catch (error) {
        return value;
      }
    },
    [historyFormatter],
  );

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
    setItemDraft(createEmptyItemDraft(categoryId));
    setEditingItemId(null);
    setItemModalOpen(true);
  };

  const openEditItem = (item: ApiMenuItem) => {
    setItemDraft(hydrateItemDraft(item));
    setEditingItemId(item.id);
    setItemModalOpen(true);
  };

  const closeItemModal = () => {
    setItemModalOpen(false);
    setEditingItemId(null);
    setItemDraft(() => {
      const fallbackCategoryId = selectedCategoryId ?? menuCategories[0]?.id ?? "";
      return createEmptyItemDraft(fallbackCategoryId);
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
        setImageError(null);
        setMenuFeedback({ kind: "success", message: "Procesando imagen…" });
        const optimized = await optimizeImageFile(file);
        setMenuFeedback({
          kind: "success",
          message: `Subiendo ${formatBytes(optimized.optimizedBytes)}…`,
        });
        const uploadResult = await uploadDesignAssetToSupabase(optimized.blob, {
          blockId: "catalog",
          itemId: editingItemId ?? "draft",
          contentType: optimized.blob.type,
        });

        setItemDraft((prev) => {
          const metadata = { ...(prev.metadata ?? {}) };
          metadata.imageName = file.name;
          metadata.imageOriginalSize = file.size;
          metadata.imageOptimizedSize = optimized.optimizedBytes;
          metadata.imageDimensions = `${optimized.width}x${optimized.height}`;
          metadata.imageQuality = Number(optimized.quality.toFixed(2));
          metadata.imageType = file.type;
          metadata.imageMime = optimized.blob.type || "image/webp";
          metadata.imageStoragePath = uploadResult.path;

          return {
            ...prev,
            imageUrl: uploadResult.url,
            metadata,
          };
        });

        setImageInfo({
          original: file.size,
          optimized: optimized.optimizedBytes,
          dimensions: `${optimized.width}×${optimized.height}`,
        });

        setMenuFeedback({ kind: "success", message: "Imagen optimizada y subida correctamente." });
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
          delete metadata.imageStoragePath;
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
    [editingItemId],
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
      delete metadata.imageStoragePath;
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

  const handleRemoveCategory = async (category: ApiMenuCategory) => {
    const confirmed = window.confirm(
      `¿Eliminar la sección "${category.name}"? Sus productos dejarán de mostrarse en el menú.`,
    );
    if (!confirmed) {
      return;
    }

    setCategoryActionLoadingId(category.id);
    try {
      await api.menu.archiveCategory(category.id);
      setMenuFeedback({ kind: "success", message: "Sección eliminada del catálogo." });
      if (categoryModalOpen) {
        closeCategoryModal();
      }
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos eliminar la sección.";
      setMenuError(message);
      setMenuFeedback({ kind: "error", message });
    } finally {
      setCategoryActionLoadingId(null);
    }
  };

  const handleToggleCategoryVisibility = async (category: ApiMenuCategory) => {
    setCategoryActionLoadingId(category.id);
    try {
      await api.menu.updateCategory(category.id, { isActive: !category.isActive });
      setMenuFeedback({
        kind: "success",
        message: category.isActive ? "Sección ocultada para los clientes." : "Sección publicada nuevamente.",
      });
      await loadMenuCatalog("refresh");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos cambiar la visibilidad de la sección.";
      setMenuFeedback({ kind: "error", message });
    } finally {
      setCategoryActionLoadingId(null);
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

      const nextCategory = menuCategories.find((category) => category.id === itemDraft.categoryId) ?? null;
      nextMetadata.section = resolveMenuSection(nextCategory);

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
      hasDiscount && item.originalPrice ? Math.round((savingsValue / item.originalPrice) * 100) : 0;
    const itemAudience = resolveAudience(item);
    const previewSection = resolveItemVariant(item, menuCategories);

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

    const priceElement = (
      <div className="combo-card__price-block">
        {hasDiscount && item.originalPrice != null && (
          <span className="combo-card__price-original">{formatCurrency(item.originalPrice)}</span>
        )}
        <div className="combo-card__price-current-row">
          <span className="combo-card__price-current">{formatCurrency(item.basePrice)}</span>
          {hasDiscount && (
            <span className="combo-card__discount-chip">{savingsPercent}% OFF</span>
          )}
        </div>
        {hasDiscount && (
          <span className="combo-card__savings" aria-hidden>
            Ahorra {formatCurrency(savingsValue)}
          </span>
        )}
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
                <span>Exclusivo</span>
                <span>registrados</span>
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
          <div className="combo-card__media-wrap" aria-hidden="true">
            <div className="combo-card__media">
              <img src={item.imageUrl ?? ""} alt="" loading="lazy" />
            </div>
          </div>
        ) : (
          <div className="combo-card__spacer" aria-hidden="true" />
        )}
        {priceElement}
        {item.description && <p className="combo-card__description">{item.description}</p>}
        <div className="combo-card__controls combo-card__controls--solo">
          <button className="btn-primary combo-card__button" type="button" disabled>
            Vista previa
          </button>
        </div>
      </article>
    );
  };

  const activeDesignBlock = BLOCK_BLUEPRINT_MAP[selectedDesignBlock];
  const activeDesignContent = designContent[selectedDesignBlock];
  const blocksForPage = DESIGN_BLOCKS.filter((block) => block.page === selectedPage);
  const editingBlueprint = blockEditorState ? BLOCK_BLUEPRINT_MAP[blockEditorState.blockId] : null;
  const editingCollectionBlueprint =
    editingBlueprint && editingBlueprint.kind === "collection" ? editingBlueprint : null;
  const editingCollectionState =
    blockEditorState?.mode === "collection-item"
      ? (() => {
          const state = designContent[blockEditorState.blockId];
          return state && state.kind === "collection" ? state : null;
        })()
      : null;
  const editingPageLabel = editingBlueprint
    ? DESIGN_PAGES.find((page) => page.id === editingBlueprint.page)?.label ?? ""
    : "";
  const editingItemIndex =
    blockEditorState?.mode === "collection-item" && editingCollectionState
      ? editingCollectionState.items.findIndex((item) => item.id === blockEditorState.itemId)
      : -1;

  const focusDesignBlock = (blockId: DesignBlockId, options?: { keepItem?: boolean }) => {
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    if (blueprint) {
      setSelectedPage(blueprint.page);
    }
    setSelectedDesignBlock(blockId);
    if (!options?.keepItem) {
      setSelectedBlockItemId(null);
    }
  };

  const focusDesignAndScroll = (blockId: DesignBlockId) => {
    focusDesignBlock(blockId);
    if (designSectionRef.current) {
      designSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleSelectPage = (page: DesignPageId) => {
    setSelectedPage(page);
    const firstBlock = PAGE_LAYOUTS[page]?.[0];
    if (firstBlock) {
      focusDesignBlock(firstBlock);
    }
  };

  const openSingleBlockEditor = (blockId: DesignBlockId, scope: "block" | "collection-meta") => {
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    const content = designContent[blockId];
    if (!blueprint) {
      return;
    }

    const fieldIds =
      scope === "collection-meta"
        ? (blueprint.kind === "collection" ? blueprint.metaFields ?? [] : [])
        : blueprint.kind === "single"
          ? blueprint.fields
          : [];
    if (!fieldIds.length) {
      return;
    }

    const sourceValues =
      scope === "collection-meta" && content?.kind === "collection"
        ? content.meta ?? {}
        : content?.kind === "single"
          ? content.values
          : {};

    const values = fieldIds.reduce<BlockFieldValues>((acc, fieldId) => {
      acc[fieldId] = sourceValues?.[fieldId] ?? "";
      return acc;
    }, {});

    setBlockEditorState({
      mode: "single",
      scope,
      blockId,
      fieldIds,
      values,
    });
  };

  const openCollectionItemEditor = (blockId: DesignBlockId, itemId: string) => {
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    const content = designContent[blockId];
    if (!blueprint || blueprint.kind !== "collection" || !content || content.kind !== "collection") {
      return;
    }
    const item = content.items.find((entry) => entry.id === itemId);
    if (!item) {
      return;
    }
    setBlockEditorState({
      mode: "collection-item",
      blockId,
      itemId,
      values: { ...item.values },
    });
  };

  const handleOpenBlockEditor = (blockId: DesignBlockId) => {
    focusDesignBlock(blockId);
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    if (!blueprint) {
      return;
    }
    if (blueprint.kind === "single") {
      openSingleBlockEditor(blockId, "block");
      return;
    }
    if (blueprint.metaFields && blueprint.metaFields.length > 0) {
      openSingleBlockEditor(blockId, "collection-meta");
      return;
    }
    const content = designContent[blockId];
    if (content.kind === "collection" && content.items[0]) {
      openCollectionItemEditor(blockId, content.items[0].id);
    }
  };

  const handleRequestEditItem = (blockId: DesignBlockId, itemId: string) => {
    focusDesignBlock(blockId, { keepItem: true });
    setSelectedBlockItemId(itemId);
    openCollectionItemEditor(blockId, itemId);
  };

  const handleCloseBlockEditor = () => {
    setBlockEditorState(null);
  };

  const handleBlockFieldChange = (field: string, value: string) => {
    setBlockEditorState((prev) => {
      if (!prev) {
        return prev;
      }
      if (prev.mode === "single") {
        return {
          ...prev,
          values: {
            ...prev.values,
            [field as BlockFieldId]: value,
          },
        };
      }
      return {
        ...prev,
        values: {
          ...prev.values,
          [field]: value,
        },
      };
    });
  };

  const handleAddBlockItem = (blockId: DesignBlockId) => {
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    const content = designContent[blockId];
    if (!blueprint || blueprint.kind !== "collection" || !content || content.kind !== "collection") {
      return;
    }
    if (content.items.length >= blueprint.maxItems) {
      setDesignFeedback(`Máximo ${blueprint.maxItems} ${blueprint.itemLabel.toLowerCase()}s en esta sección.`);
      return;
    }
    const newItem = createCollectionItem(blueprint);
    setDesignContent((prev) => {
      const state = prev[blockId];
      if (!state || state.kind !== "collection") {
        return prev;
      }
      return {
        ...prev,
        [blockId]: {
          ...state,
          items: [...state.items, newItem],
        },
      };
    });
    focusDesignBlock(blockId, { keepItem: true });
    setSelectedBlockItemId(newItem.id);
    setBlockEditorState({
      mode: "collection-item",
      blockId,
      itemId: newItem.id,
      values: { ...newItem.values },
    });
    setDesignFeedback(`${blueprint.itemLabel} agregado.`);
  };

  const handleBlockImageFile = async (
    fieldId: string,
    file: File | null,
    context: { blockId: DesignBlockId; itemId?: string },
  ) => {
    if (!file) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      setDesignFeedback("Seleccioná un archivo de imagen (JPG, PNG, WebP).");
      return;
    }
    if (file.size > MAX_RAW_IMAGE_SIZE) {
      setDesignFeedback("La imagen pesa demasiado. Usá un archivo menor a 5 MB.");
      return;
    }
    try {
      setBlockImageUploadingField(fieldId);
      setDesignFeedback("Procesando imagen…");
      const optimized = await optimizeImageFile(file);
      setDesignFeedback(`Subiendo imagen (${formatBytes(optimized.optimizedBytes)})…`);
      const result = await uploadDesignAssetToSupabase(optimized.blob, {

        blockId: context.blockId,
        itemId: context.itemId,
        contentType: optimized.blob.type,
      });
      handleBlockFieldChange(fieldId, result.url);
      setDesignFeedback("Imagen actualizada correctamente.");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "No pudimos procesar la imagen seleccionada.";
      setDesignFeedback(message);
    } finally {
      setBlockImageUploadingField((current) => (current === fieldId ? null : current));
    }
  };

  const handleRemoveBlockItem = (blockId: DesignBlockId, itemId: string) => {
    const blueprint = BLOCK_BLUEPRINT_MAP[blockId];
    const content = designContent[blockId];
    if (!blueprint || blueprint.kind !== "collection" || !content || content.kind !== "collection") {
      return;
    }
    if (content.items.length <= blueprint.minItems) {
      setDesignFeedback(`Necesitás al menos ${blueprint.minItems} ${blueprint.itemLabel.toLowerCase()}s activos.`);
      return;
    }
    setDesignContent((prev) => {
      const state = prev[blockId];
      if (!state || state.kind !== "collection") {
        return prev;
      }
      return {
        ...prev,
        [blockId]: {
          ...state,
          items: state.items.filter((item) => item.id !== itemId),
        },
      };
    });
    if (selectedBlockItemId === itemId) {
      setSelectedBlockItemId(null);
    }
    if (
      blockEditorState?.mode === "collection-item" &&
      blockEditorState.blockId === blockId &&
      blockEditorState.itemId === itemId
    ) {
      setBlockEditorState(null);
    }
  };

  const handleSaveBlock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!blockEditorState) {
      return;
    }

    if (blockEditorState.mode === "single") {
      const trimmedValues = blockEditorState.fieldIds.reduce<BlockFieldValues>((acc, fieldId) => {
        const rawValue = blockEditorState.values[fieldId] ?? "";
        acc[fieldId] = rawValue.trim();
        return acc;
      }, {});

      setDesignContent((current) => {
        const previous = current[blockEditorState.blockId];
        if (blockEditorState.scope === "collection-meta" && previous?.kind === "collection") {
          return {
            ...current,
            [blockEditorState.blockId]: {
              ...previous,
              meta: trimmedValues,
            },
          };
        }
        return {
          ...current,
          [blockEditorState.blockId]: {
            kind: "single",
            values: trimmedValues,
          },
        };
      });
    } else {
      const trimmedValues = Object.entries(blockEditorState.values).reduce<Record<string, string>>((acc, [key, rawValue]) => {
        acc[key] = rawValue?.trim?.() ?? "";
        return acc;
      }, {});

      setDesignContent((current) => {
        const previous = current[blockEditorState.blockId];
        if (!previous || previous.kind !== "collection") {
          return current;
        }
        return {
          ...current,
          [blockEditorState.blockId]: {
            ...previous,
            items: previous.items.map((item) =>
              item.id === blockEditorState.itemId ? { ...item, values: trimmedValues } : item,
            ),
          },
        };
      });
    }

    setDesignFeedback("Cambios guardados localmente.");
    setBlockEditorState(null);
  };

  return (
    <>
      {menuSlugOptions.length > 0 && (
        <datalist id={MENU_SLUG_DATALIST_ID}>
          {menuSlugOptions.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.label}
            </option>
          ))}
        </datalist>
      )}
      <div className={publishStyles.publishLayout}>
        <section className={publishStyles.publishHero}>
          <div>
            <p className={publishStyles.publishHeroEyebrow}>Panel “ArtisLeona”</p>
            <h1>Publicá promos y ofertas</h1>
            <p>Mirás el wireframe, cambiás el catálogo y publicás en un toque.</p>
          </div>
          <div className={publishStyles.publishHeroShortcuts}>
            {["Pedidos", "Clientes", "Descuentos", "Publicar"].map((label) => (
              <button key={label} type="button" className="chip-action chip-action--neutral" disabled={label === "Publicar"}>
                {label}
              </button>
            ))}
          </div>
        </section>

        <section ref={designSectionRef} className={publishStyles.designViewport}>
          <div className={publishStyles.designViewportHeader}>
            <div>
              <p className={publishStyles.sectionEyebrow}>Paso 1 · Wireframe</p>
              <h2>Revisá cómo se ve</h2>
            </div>
            <div className={publishStyles.designTabs}>
              {DESIGN_PAGES.map((page) => (
                <button
                  key={`tab-${page.id}`}
                  type="button"
                  className={`${publishStyles.designTab}${selectedPage === page.id ? ` ${publishStyles.designTabActive}` : ""}`}
                  onClick={() => handleSelectPage(page.id)}
                >
                  {page.label}
                </button>
              ))}
            </div>
          </div>
          <section className={publishStyles.designBuilder}>
            <div className={publishStyles.publishStatusCard}>
              <div>
                <span
                  className={`${publishStyles.publishStatusPill}${designPublishing ? ` ${publishStyles.publishStatusPillBusy}` : globalPending ? ` ${publishStyles.publishStatusPillPending}` : ` ${publishStyles.publishStatusPillReady}`}`}
                >
                  {globalStatusLabel}
                </span>
                <p className={publishStyles.publishStatusHelper}>{globalStatusHelper}</p>
                {publishStatusLoading && <small>Cargando historial…</small>}
                {publishStatusError && <small className={publishStyles.publishStatusError}>{publishStatusError}</small>}
                <small className={publishStyles.publishStatusMeta}>Última publicación · {lastPublishedLabel}</small>
              </div>
              <div className={publishStyles.publishHistoryTimeline}>
                <p className={publishStyles.publishHistoryLabel}>Historial rápido</p>
                {publishHistory.length === 0 ? (
                  <p>Sin publicaciones registradas todavía.</p>
                ) : (
                  <ul>
                    {publishHistory.slice(0, 4).map((entry) => (
                      <li key={entry.id}>
                        <div className={publishStyles.publishHistoryDot} aria-hidden="true" />
                        <div>
                          <strong>{formatHistoryDate(entry.publishedAt)}</strong>
                          <span>{entry.publishedBy ?? "Sin identificar"}</span>
                          <small>
                            {entry.menuSummary.categories} secciones · {entry.menuSummary.products} productos
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <header className={publishStyles.designBuilderHeader}>
              <div>
                <h3>Vista previa de {selectedPage === "home" ? "Home" : "Menú"}</h3>
                <p>Lo que ves acá es lo que verá el cliente después de publicar.</p>
              </div>
              <span className={publishStyles.designBuilderBadge}>Beta</span>
            </header>
            <div className={publishStyles.designBuilderInfo}>
              ⚡ Los bloques destacados se completan solos con el catálogo. Si editás un texto acá, lo respetamos igual.
            </div>
            <div className={publishStyles.designBuilderPublishBar}>
              <div className={publishStyles.designBuilderPublishCopy}>
                <span className={publishStateClassName} aria-live="polite">
                  {designStatusLabel}
                </span>
                <span className={publishStyles.designBuilderPublishMeta}>
                  Última publicación · {lastPublishedLabel}
                  {designMetadata?.updatedBy ? ` · ${designMetadata.updatedBy}` : ""}
                </span>
              </div>
              <button
                type="button"
                className={`${publishStyles.designBuilderPublishButton}${designPublishing ? ` ${publishStyles.designBuilderPublishButtonBusy}` : ""}`}
                onClick={handlePublishDesign}
                disabled={!canPublishDesign}
              >
                {designPublishing && <span className={publishStyles.designBuilderPublishSpinner} aria-hidden="true" />}
                {publishButtonLabel}
              </button>
            </div>
            {(designInitialLoading || designLoadError || designPublishError) && (
              <div className={publishStyles.designBuilderStatus}>
                {designInitialLoading && <span>Cargando contenido remoto…</span>}
                {designLoadError && (
                  <span>
                    {designLoadError}
                    <button
                      type="button"
                      className="chip-action chip-action--neutral"
                      onClick={handleReloadDesignContent}
                    >
                      Reintentar
                    </button>
                  </span>
                )}
                {designPublishError && (
                  <span className={publishStyles.designBuilderFeedbackError}>
                    {designPublishError}
                    <button
                      type="button"
                      className="chip-action chip-action--neutral"
                      onClick={handlePublishDesign}
                      disabled={designPublishing}
                    >
                      Reintentar
                    </button>
                  </span>
                )}
              </div>
            )}
            <div className={publishStyles.designBlockList}>
              {blocksForPage.map((block) => (
                <div key={block.id} className={publishStyles.designBlockRow}>
                  <button
                    type="button"
                    className={`${publishStyles.designBlockButton}${
                      selectedDesignBlock === block.id ? ` ${publishStyles.designBlockButtonActive}` : ""
                    }`}
                    onClick={() => focusDesignBlock(block.id)}
                  >
                    <strong>{block.label}</strong>
                    <small>{block.helper}</small>
                  </button>
                </div>
              ))}
            </div>
            {activeDesignBlock?.kind === "collection" && activeDesignContent?.kind === "collection" && (
              <div className={publishStyles.designBuilderCollectionActions}>
                <button
                  type="button"
                  className="btn-primary btn-pill"
                  onClick={() => handleAddBlockItem(selectedDesignBlock)}
                  disabled={activeDesignContent.items.length >= activeDesignBlock.maxItems}
                >
                  + {activeDesignBlock.itemLabel}
                </button>
              </div>
            )}
            {/* existing block rendering remains below */}
          </section>
        </section>

        <section className={publishStyles.publishWorkspace}>
          <div className={publishStyles.sectionLead}>
            <div>
              <p className={publishStyles.sectionEyebrow}>Paso 2 · Catálogo</p>
              <h2>Actualizá tus secciones</h2>
              <p className={publishStyles.publishLeadCopy}>
                Tocá una sección para editarla, ocultarla o sumar productos nuevos.
              </p>
            </div>
            <div className={publishStyles.sectionLeadAside}>
              <p>Al guardar, todo se refleja arriba en el wireframe.</p>
            </div>
          </div>
          <div className={publishStyles.publishCategoryCarousel}>
            {menuCategories.map((category) => (
              <button
                key={`carousel-${category.id}`}
                type="button"
                className={`${publishStyles.publishCategoryPill}${
                  selectedCategoryId === category.id ? ` ${publishStyles.publishCategoryPillActive}` : ""
                }`}
                onClick={() => setSelectedCategoryId(category.id)}
              >
                <strong>{category.name}</strong>
                <small>{category.items.length} prod.</small>
              </button>
            ))}
            <button type="button" className={publishStyles.publishCategoryPill} onClick={openCreateCategory}>
              + Nueva sección
            </button>
          </div>
          <div className={publishStyles.publishGrid}>
            <aside className={publishStyles.publishSidebar}>
              <div className={publishStyles.publishSidebarHeader}>
                <div>
                  <h3>Secciones del menú</h3>
                  <span>Elegí qué parte querés actualizar.</span>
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
                    {currentCategory && (
                      <button
                        type="button"
                        className={`btn-ghost btn-pill ${publishStyles.publishDangerButton}`}
                        onClick={() => handleRemoveCategory(currentCategory)}
                        disabled={categoryActionLoadingId === currentCategory.id}
                      >
                        {categoryActionLoadingId === currentCategory.id ? "Eliminando…" : "Eliminar sección"}
                      </button>
                    )}
                    {currentCategory && (
                      <button
                        type="button"
                        className="chip-action chip-action--neutral"
                        onClick={() => handleToggleCategoryVisibility(currentCategory)}
                        disabled={categoryActionLoadingId === currentCategory.id}
                      >
                        {categoryActionLoadingId === currentCategory.id
                          ? "Actualizando…"
                          : currentCategory.isActive
                          ? "Ocultar"
                          : "Publicar"}
                      </button>
                    )}
                  </div>
                </>
              )}
            </aside>
            <div className={publishStyles.publishContent}>
              <div className={publishStyles.publishToolbar}>
                <div>
                  <h2>Gestioná tus productos</h2>
                  <p className={publishStyles.publishHelper}>Toque una sección para editar, ocultar o sumar nuevos items.</p>
                </div>
                <div className={publishStyles.publishToolbarActions}>
                  <button
                    type="button"
                    className="btn-primary btn-pill"
                    onClick={openCreateItem}
                    disabled={!menuCategories.length}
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
                  <p>No hay secciones activas.</p>
                  <button type="button" className="btn-primary btn-pill" onClick={openCreateCategory}>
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
                    const itemCategory = menuCategories.find((category) => category.id === item.categoryId) ?? null;
                    const designTargetBlock = resolveDesignTargetForCategory(itemCategory);
                    return (
                      <div key={item.id} className={publishStyles.publishCard}>
                        <div className={publishStyles.publishCardPreview}>{renderItemPreview(item)}</div>
                        <div className={publishStyles.publishCardMeta}>
                              <span>{item.isVisible ? "Visible en el menú" : "Oculto para clientes"}</span>
                              <span>Formato: {MENU_VARIANT_LABELS[resolveItemVariant(item, menuCategories)]}</span>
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
                          {designTargetBlock && (
                            <button
                              type="button"
                              className="chip-action chip-action--neutral"
                              onClick={() => focusDesignAndScroll(designTargetBlock)}
                            >
                              <Eye size={14} /> Ver en wireframe
                            </button>
                          )}
                          <button
                            type="button"
                            className="chip-action chip-action--neutral"
                            onClick={() => openEditItem(item)}
                          >
                          <Edit3 size={14} /> Editar
                        </button>
                        <div className={publishStyles.publishOptionActions}>
                          <button
                            type="button"
                            className="chip-action chip-action--neutral"
                            onClick={() => handleToggleItemVisibility(item)}
                            disabled={itemActionLoading === item.id}
                          >
                            {itemActionLoading === item.id ? (
                              "Guardando…"
                            ) : item.isVisible ? (
                              <>
                                <EyeOff size={14} /> Ocultar
                              </>
                            ) : (
                              <>
                                <Eye size={14} /> Publicar
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            className="chip-action chip-action--danger"
                            onClick={() => handleRemoveItem(item)}
                            disabled={itemActionLoading === item.id}
                          >
                            <Trash2 size={14} /> Eliminar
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
          </div>
        </section>

      <section className={publishStyles.designBuilder}>
        <div className={publishStyles.designBuilderPreview}>
          <div className={publishStyles.designPageTabs}>
            {DESIGN_PAGES.map((page) => (
              <button
                key={page.id}
                type="button"
                className={`${publishStyles.designPageTab}${selectedPage === page.id ? ` ${publishStyles.designPageTabActive}` : ""}`}
                onClick={() => handleSelectPage(page.id)}
              >
                {page.label}
              </button>
            ))}
          </div>
          <p className={publishStyles.designPreviewHint}>Deslizá horizontalmente para ver las otras páginas</p>
          <div className={publishStyles.designPreviewTrack}>
            {DESIGN_PAGES.map((page) => (
              <div
                key={`preview-${page.id}`}
                className={`${publishStyles.designPreviewPhoneWrapper}${selectedPage === page.id ? ` ${publishStyles.designPreviewPhoneWrapperActive}` : ""}`}
                onClick={() => handleSelectPage(page.id)}
                role="group"
                aria-label={`Wireframe ${page.label}`}
              >
                <DesignPreviewPhone
                  page={page.id}
                  activeBlock={selectedDesignBlock}
                  selectedItemId={selectedBlockItemId}
                  content={designContent}
                  onSelect={focusDesignBlock}
                  onEditBlock={handleOpenBlockEditor}
                  onEditItem={handleRequestEditItem}
                  onAddItem={handleAddBlockItem}
                  onRemoveItem={handleRemoveBlockItem}
                />
                <span className={publishStyles.designPreviewPageLabel}>{page.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className={publishStyles.designBuilderPanel}>
          <div className={publishStyles.publishStatusCard}>
            <div>
              <span
                className={`${publishStyles.publishStatusPill}${
                  designPublishing
                    ? ` ${publishStyles.publishStatusPillBusy}`
                    : globalPending
                      ? ` ${publishStyles.publishStatusPillPending}`
                      : ` ${publishStyles.publishStatusPillReady}`
                }`}
              >
                {globalStatusLabel}
              </span>
              <p className={publishStyles.publishStatusHelper}>{globalStatusHelper}</p>
              {publishStatusLoading && <small>Cargando historial…</small>}
              {publishStatusError && <small className={publishStyles.publishStatusError}>{publishStatusError}</small>}
              <small className={publishStyles.publishStatusMeta}>Última publicación · {lastPublishedLabel}</small>
            </div>
            <div className={publishStyles.publishHistoryTimeline}>
              <p className={publishStyles.publishHistoryLabel}>Paso 3 · Publicaciones recientes</p>
              {publishHistory.length === 0 ? (
                <p>Sin publicaciones registradas todavía.</p>
              ) : (
                <ul>
                  {publishHistory.slice(0, 4).map((entry) => (
                    <li key={entry.id}>
                      <div className={publishStyles.publishHistoryDot} aria-hidden="true" />
                      <div>
                        <strong>{formatHistoryDate(entry.publishedAt)}</strong>
                        <span>{entry.publishedBy ?? "Sin identificar"}</span>
                        <small>
                          {entry.menuSummary.categories} secciones · {entry.menuSummary.products} productos
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <header className={publishStyles.designBuilderHeader}>
            <div>
              <h3>Constructor visual</h3>
              <p>Seleccioná un bloque para editar su contenido visual.</p>
            </div>
            <span className={publishStyles.designBuilderBadge}>Beta</span>
          </header>
          <div className={publishStyles.designBuilderInfo}>
            <span>⚡ Los bloques destacados se sincronizan solos con el catálogo. Si cambiás un texto acá, lo respetamos igual.</span>
          </div>
          <div className={publishStyles.designBuilderPublishBar}>
            <div className={publishStyles.designBuilderPublishCopy}>
              <span className={publishStateClassName} aria-live="polite">
                {designStatusLabel}
              </span>
              <span className={publishStyles.designBuilderPublishMeta}>
                Última publicación · {lastPublishedLabel}
                {designMetadata?.updatedBy ? ` · ${designMetadata.updatedBy}` : ""}
              </span>
              <span className={publishStyles.designBuilderPublishMeta}>
                Al publicar sincronizás todas las páginas (home y menú) con el sitio público.
              </span>
            </div>
            <button
              type="button"
              className={`${publishStyles.designBuilderPublishButton}${designPublishing ? ` ${publishStyles.designBuilderPublishButtonBusy}` : ""}`}
              onClick={handlePublishDesign}
              disabled={!canPublishDesign}
            >
              {designPublishing && <span className={publishStyles.designBuilderPublishSpinner} aria-hidden="true" />}
              {publishButtonLabel}
            </button>
          </div>
          {(designInitialLoading || designLoadError || designPublishError) && (
            <div className={publishStyles.designBuilderStatus}>
              {designInitialLoading && <span>Cargando contenido remoto…</span>}
              {designLoadError && (
                <span>
                  {designLoadError}
                  <button
                    type="button"
                    className="chip-action chip-action--neutral"
                    onClick={handleReloadDesignContent}
                  >
                    Reintentar
                  </button>
                </span>
              )}
              {designPublishError && (
                <span className={publishStyles.designBuilderFeedbackError}>
                  {designPublishError}
                  <button
                    type="button"
                    className="chip-action chip-action--neutral"
                    onClick={handlePublishDesign}
                    disabled={designPublishing}
                  >
                    Reintentar
                  </button>
                </span>
              )}
            </div>
          )}
          <div className={publishStyles.designBlockList}>
            {blocksForPage.map((block) => (
              <div key={block.id} className={publishStyles.designBlockRow}>
                <button
                  type="button"
                  className={`${publishStyles.designBlockButton}${
                    selectedDesignBlock === block.id ? ` ${publishStyles.designBlockButtonActive}` : ""
                  }`}
                  onClick={() => focusDesignBlock(block.id)}
                >
                  <strong>{block.label}</strong>
                  <small>{block.helper}</small>
                </button>
                <button
                  type="button"
                  className={publishStyles.designBlockEdit}
                  aria-label={`Editar ${block.label}`}
                  onClick={() => handleOpenBlockEditor(block.id)}
                >
                  <Edit3 size={14} />
                </button>
              </div>
            ))}
          </div>
          <div className={publishStyles.designBuilderForm}>
            <h4>
              {activeDesignBlock?.label ?? "Bloque"}
              <small> · {DESIGN_PAGES.find((page) => page.id === selectedPage)?.label ?? ""}</small>
            </h4>
            <p>{activeDesignBlock?.helper}</p>
            {activeDesignBlock && activeDesignContent && (
              <div className={publishStyles.designBuilderFields}>
                {activeDesignBlock.kind === "single" && activeDesignContent.kind === "single" ? (
                  <>
                    <div className={publishStyles.designBuilderSummary}>
                      {activeDesignBlock.fields.map((fieldId) => (
                        <div key={fieldId} className={publishStyles.designBuilderSummaryRow}>
                          <span>{FIELD_LABELS[fieldId]}</span>
                          <strong>{activeDesignContent.values[fieldId] || "Sin definir"}</strong>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn-primary btn-pill"
                      onClick={() => openSingleBlockEditor(selectedDesignBlock, "block")}
                    >
                      Editar contenido
                    </button>
                  </>
                ) : activeDesignBlock.kind === "collection" && activeDesignContent.kind === "collection" ? (
                  <>
                    {activeDesignBlock.metaFields && activeDesignBlock.metaFields.length > 0 && (
                      <div className={publishStyles.designBuilderSummary}>
                        <div className={publishStyles.designBuilderSummaryHeader}>
                          <span>Encabezado</span>
                          <button
                            type="button"
                            className="chip-action chip-action--neutral"
                            onClick={() => openSingleBlockEditor(selectedDesignBlock, "collection-meta")}
                          >
                            Editar
                          </button>
                        </div>
                        {activeDesignBlock.metaFields.map((fieldId) => (
                          <div key={fieldId} className={publishStyles.designBuilderSummaryRow}>
                            <span>{FIELD_LABELS[fieldId]}</span>
                            <strong>{activeDesignContent.meta?.[fieldId] || "Sin definir"}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className={publishStyles.designBuilderHint}>
                      {activeDesignContent.items.length} {activeDesignBlock.itemLabel.toLowerCase()}
                      {activeDesignContent.items.length === 1 ? "" : "s"} configurados.
                    </p>
                    {activeDesignBlock.id === "deals" && (
                      <p className={publishStyles.designBuilderHint}>
                        Para que el botón “+” funcione en el home, completá el <strong>slug</strong> del producto real.
                      </p>
                    )}
                    <div className={publishStyles.designBuilderFormActions}>
                      {activeDesignContent.items[0] && (
                        <button
                          type="button"
                          className="btn-ghost btn-pill"
                          onClick={() => handleRequestEditItem(selectedDesignBlock, activeDesignContent.items[0].id)}
                        >
                          Editar {activeDesignBlock.itemLabel.toLowerCase()}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-primary btn-pill"
                        onClick={() => handleAddBlockItem(selectedDesignBlock)}
                        disabled={
                          activeDesignBlock.kind === "collection" &&
                          activeDesignContent.items.length >= activeDesignBlock.maxItems
                        }
                      >
                        Agregar {activeDesignBlock.itemLabel.toLowerCase()}
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            )}
            {designFeedback && <p className={publishStyles.designBuilderFeedback}>{designFeedback}</p>}
          </div>
        </div>
      </section>
      <div className={publishStyles.publishMobileBar}>
        <button type="button" className="btn-ghost btn-pill" onClick={openCreateItem} disabled={!menuCategories.length}>
          Nuevo producto
        </button>
        <button
          type="button"
          className="btn-primary btn-pill"
          onClick={handlePublishDesign}
          disabled={!canPublishDesign}
        >
          {designPublishing ? "Publicando…" : "Publicar sitio"}
        </button>
      </div>
      </div>

      {blockEditorState && (
        <div className="admin-modal" role="dialog" aria-modal="true">
          <div className="admin-modal__box admin-modal__box--builder">
            <header className="admin-modal__header">
              <div>
                <h3>
                  {editingBlueprint?.label ?? "Bloque"}
                  <small>
                    {" "}
                    ·{" "}
                    {blockEditorState.mode === "collection-item"
                      ? `${editingCollectionBlueprint?.itemLabel ?? "Item"}${
                          editingItemIndex >= 0 ? ` #${editingItemIndex + 1}` : ""
                        }`
                      : blockEditorState.scope === "collection-meta"
                        ? "Encabezado"
                        : "Contenido"}
                    {" "}
                    · {editingPageLabel}
                  </small>
                </h3>
                <p>
                  {blockEditorState.mode === "collection-item"
                    ? "Actualizá esta tarjeta para ver los cambios en el wireframe."
                    : blockEditorState.scope === "collection-meta"
                      ? "Editá los textos del encabezado que acompaña al bloque."
                      : "Modificá el copy principal del bloque."}
                </p>
              </div>
              <button type="button" className="admin-modal__close" onClick={handleCloseBlockEditor} aria-label="Cerrar">
                ×
              </button>
            </header>
            <form className="admin-modal__body" onSubmit={handleSaveBlock}>
              {blockEditorState.mode === "single" &&
                blockEditorState.fieldIds.map((fieldId) => {
                  const value = blockEditorState.values[fieldId] ?? "";
                  const limit = BLOCK_FIELD_LIMITS[fieldId];
                  const metrics = getCharMetrics(value, limit);
                  return (
                    <label key={fieldId} className={publishStyles.designBuilderFieldEdit}>
                      <span>
                        {FIELD_LABELS[fieldId]}
                        <small>
                          {" "}
                          {metrics.remaining}
                          {" "}caracteres disponibles
                        </small>
                      </span>
                      {fieldId === "body" ? (
                        <textarea
                          rows={4}
                          value={value}
                          maxLength={limit}
                          onChange={(event) => handleBlockFieldChange(fieldId, event.target.value)}
                        />
                      ) : (
                        <input
                          type="text"
                          value={value}
                          maxLength={limit}
                          onChange={(event) => handleBlockFieldChange(fieldId, event.target.value)}
                        />
                      )}
                    </label>
                  );
                })}
              {blockEditorState.mode === "collection-item" &&
                editingCollectionBlueprint &&
                editingCollectionBlueprint.itemFields.map((field) => {
                  const value = blockEditorState.values[field.id] ?? "";
                  const limit = field.maxLength ?? FIELD_LIMITS.description;
                  const metrics = field.kind === "text" || field.kind === "textarea" || field.kind === "badge"
                    ? getCharMetrics(value, limit)
                    : null;
                  const uploadContext = { blockId: blockEditorState.blockId, itemId: blockEditorState.itemId };
                  const tooltip =
                    field.id === "productSlug"
                      ? "Usamos este nombre corto para asociar la oferta con el producto real (ej. combo-familiar)."
                      : undefined;
                  const isProductSlugField = field.id === "productSlug";
                  const slugMatch = isProductSlugField && value ? menuSlugLookup.get(value) : null;
                  const slugHelper = isProductSlugField
                    ? value
                      ? slugMatch
                        ? `Conectado a ${slugMatch.label}${slugMatch.isVisible ? "" : " (oculto para clientes)"}.`
                        : "No encontramos ese slug en el catálogo público."
                      : "Elegí un slug del catálogo para que el botón agregue el producto real."
                    : null;
                  const slugListId =
                    isProductSlugField && menuSlugOptions.length ? MENU_SLUG_DATALIST_ID : undefined;

                  if (field.kind === "image") {
                    return (
                      <label key={field.id} className={publishStyles.designBuilderFieldEdit}>
                        <span>{field.label}</span>
                        <div className={publishStyles.designBuilderImageControls}>
                          <input
                            type="url"
                            value={value}
                            placeholder={field.placeholder}
                            onChange={(event) => handleBlockFieldChange(field.id, event.target.value)}
                          />
                          <div className={publishStyles.designBuilderImageButtons}>
                            <input
                              ref={(node) => {
                                if (node) {
                                  blockImageInputRefs.current[field.id] = node;
                                }
                              }}
                              type="file"
                              accept="image/*"
                              className={publishStyles.designBuilderImageInput}
                              onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                handleBlockImageFile(field.id, file, uploadContext);
                                event.target.value = "";
                              }}
                            />
                            <button
                              type="button"
                              className={publishStyles.designBuilderImageButton}
                              onClick={() => blockImageInputRefs.current[field.id]?.click()}
                            >
                              <Camera size={16} />
                              {blockImageUploadingField === field.id ? "Subiendo…" : "Tomar / subir"}
                            </button>
                            {value && (
                              <button
                                type="button"
                                className="chip-action chip-action--neutral"
                                onClick={() => handleBlockFieldChange(field.id, "")}
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                          </div>
                        {blockImageUploadingField === field.id && (
                          <span className={publishStyles.designBuilderHint}>Subiendo imagen…</span>
                        )}
                        {value && (
                          <div className={publishStyles.designBuilderImagePreview}>
                            <img src={value} alt={field.label} />
                          </div>
                        )}
                      </label>
                    );
                  }

                  return (
                    <label key={field.id} className={publishStyles.designBuilderFieldEdit}>
                      <span title={tooltip}>
                        {field.label}
                        {metrics && (
                          <small>
                            {" "}
                            {metrics.remaining}
                            {" "}caracteres disponibles
                          </small>
                        )}
                      </span>
                      {field.kind === "textarea" ? (
                        <textarea
                          rows={4}
                          value={value}
                          maxLength={limit}
                          onChange={(event) => handleBlockFieldChange(field.id, event.target.value)}
                        />
                      ) : field.kind === "price" ? (
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={value}
                          onChange={(event) => handleBlockFieldChange(field.id, event.target.value)}
                        />
                      ) : (
                        <input
                          type="text"
                          value={value}
                          maxLength={limit}
                          placeholder={field.placeholder}
                          list={slugListId}
                          title={tooltip}
                          onChange={(event) => handleBlockFieldChange(field.id, event.target.value)}
                        />
                      )}
                      {isProductSlugField && slugHelper && (
                        <span className={publishStyles.designBuilderHint}>{slugHelper}</span>
                      )}
                    </label>
                  );
                })}
              <div className="admin-modal__actions">
                <button type="button" className="btn-ghost" onClick={handleCloseBlockEditor}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primary">
                  Guardar
                </button>
              </div>
              <p className={publishStyles.designBuilderHint}>
                Los cambios se almacenan en esta sesión. Próximamente se publicarán directamente en el home/menú.
              </p>
            </form>
          </div>
        </div>
      )}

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
                  <span>Subtítulo (opcional)</span>
                  <input
                    type="text"
                    value={categoryDraft.description}
                    onChange={(event) =>
                      setCategoryDraft((prev) => ({ ...prev, description: event.target.value }))
                    }
                    maxLength={120}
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
                        setItemDraft((prev) => ({
                          ...prev,
                          categoryId: nextCategoryId,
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
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Precio base *</span>
                    </div>
                    <input
                      type="number"
                      value={itemDraft.basePrice}
                      onChange={(event) => setItemDraft((prev) => ({ ...prev, basePrice: event.target.value }))}
                      required
                    />
                  </label>
                  <label className={publishStyles.publishField}>
                    <div className={publishStyles.publishFieldHeader}>
                      <span>Precio original</span>
                    </div>
                    <input
                      type="number"
                      value={itemDraft.originalPrice}
                      onChange={(event) =>
                        setItemDraft((prev) => ({ ...prev, originalPrice: event.target.value }))
                      }
                    />
                  </label>
                  <label className={publishStyles.publishField}>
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
                        }}
                        placeholder="Pegá una URL o subí un archivo"
                      />
                      <div className={publishStyles.publishImageButtons}>
                        <button
                          type="button"
                          className="chip-action chip-action--neutral"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={imageProcessing}
                        >
                          {imageProcessing ? "Procesando…" : "Subir imagen"}
                        </button>
                        {itemDraft.imageUrl && (
                          <button type="button" className="chip-action chip-action--danger" onClick={handleClearImage}>
                            Quitar
                          </button>
                        )}
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(event) => handleImageFileChange(event.target.files?.[0] ?? null)}
                      />
                      {imageInfo && (
                        <span className={publishStyles.publishImageMeta}>
                          Optimizada: {(imageInfo.optimized / 1024).toFixed(1)} KB · {imageInfo.dimensions}
                        </span>
                      )}
                      {imageError && (
                        <span className={publishStyles.publishImageMetaError}>{imageError}</span>
                      )}
                    </div>
                  </label>
                  <label className={publishStyles.publishField}>
                    <span>Etiqueta (opcional)</span>
                    <input
                      type="text"
                      value={itemDraft.badgeLabel}
                      onChange={(event) => setItemDraft((prev) => ({ ...prev, badgeLabel: event.target.value }))}
                      maxLength={FIELD_LIMITS.badge}
                    />
                  </label>
                  <label className={publishStyles.publishField}>
                    <span>Orden</span>
                    <input
                      type="number"
                      value={itemDraft.sortOrder}
                      onChange={(event) => setItemDraft((prev) => ({ ...prev, sortOrder: event.target.value }))}
                    />
                  </label>
                  <div className={publishStyles.publishToggleGrid}>
                    <label className="form-switch">
                      <input
                        type="checkbox"
                        checked={itemDraft.highlight}
                        onChange={(event) => setItemDraft((prev) => ({ ...prev, highlight: event.target.checked }))}
                      />
                      <span>Destacado</span>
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
                    <label className="form-switch">
                      <input
                        type="checkbox"
                        checked={itemDraft.isVisible}
                        onChange={(event) => setItemDraft((prev) => ({ ...prev, isVisible: event.target.checked }))}
                      />
                      <span>Visible en el menú</span>
                    </label>
                  </div>
                  <div className={`${publishStyles.publishAudience} ${publishStyles.publishFieldSpan}`}>
                    <div className={publishStyles.publishAudienceHeader}>
                      <span>Disponibilidad</span>
                      <small>Elegí quién puede verlo en la carta.</small>
                    </div>
                    <div
                      className={publishStyles.publishAudienceGroup}
                      role="radiogroup"
                      aria-label="Disponibilidad del producto"
                    >
                      {AUDIENCE_OPTIONS.map((option) => {
                        const checked = itemDraft.audience === option.value;
                        return (
                          <label
                            key={option.value}
                            className={`${publishStyles.publishAudienceOption}${
                              checked ? ` ${publishStyles.publishAudienceOptionActive}` : ""
                            }`}
                          >
                            <input
                              type="radio"
                              name="item-audience"
                              value={option.value}
                              checked={checked}
                              onChange={() =>
                                setItemDraft((prev) => ({
                                  ...prev,
                                  audience: option.value,
                                }))
                              }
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
