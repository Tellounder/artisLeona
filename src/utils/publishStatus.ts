import type { ApiMenuCategory } from "utils/api";

export const PUBLISH_STATUS_EVENT = "publish:status-update";

export type PublishLogEntry = {
  id: string;
  publishedAt: string;
  publishedBy: string | null;
  menuVersion?: string | null;
  menuSummary: {
    categories: number;
    products: number;
  };
};

export type PublishMetaState = {
  lastMenuVersion?: string | null;
};

export type PublishStatusEventDetail = {
  history: PublishLogEntry[];
  meta: PublishMetaState;
};

export const emitPublishStatusUpdate = (detail: PublishStatusEventDetail) => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent(PUBLISH_STATUS_EVENT, { detail }));
  } catch (error) {
    console.warn("No pudimos despachar el evento de estado de publicación", error);
  }
};

export const computeMenuSummary = (categories: ApiMenuCategory[]) => ({
  categories: categories.length,
  products: categories.reduce((acc, category) => acc + category.items.length, 0),
});

export const getLatestMenuUpdate = (categories: ApiMenuCategory[]): string | null => {
  const timestamps: number[] = [];
  categories.forEach((category) => {
    if (category.updatedAt) {
      const parsed = Date.parse(category.updatedAt);
      if (!Number.isNaN(parsed)) {
        timestamps.push(parsed);
      }
    }
    category.items.forEach((item) => {
      if (item.updatedAt) {
        const parsed = Date.parse(item.updatedAt);
        if (!Number.isNaN(parsed)) {
          timestamps.push(parsed);
        }
      }
    });
  });
  if (!timestamps.length) {
    return null;
  }
  return new Date(Math.max(...timestamps)).toISOString();
};

export const buildPublishPayload = (categories: ApiMenuCategory[], menuVersion: string | null) => ({
  menuVersion,
  menuSummary: computeMenuSummary(categories),
});
