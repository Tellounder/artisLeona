import { getIdToken } from "./firebase";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
const API_KEY = import.meta.env.VITE_API_KEY;

type AuthMode = "none" | "optional" | "required";

type FetchOptions = RequestInit & {
  json?: unknown;
  authMode?: AuthMode;
};

export type ApiMenuItemOption = {
  id: string;
  label: string;
  description?: string | null;
  priceModifier?: number | null;
  sortOrder: number;
  isDefault: boolean;
};

export type ApiMenuItem = {
  id: string;
  categoryId: string;
  productId?: string | null;
  slug: string;
  name: string;
  shortName?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  badgeLabel?: string | null;
  highlight: boolean;
  basePrice: number;
  originalPrice?: number | null;
  isLocked: boolean;
  requiresSide: boolean;
  isShareable: boolean;
  isVisible: boolean;
  sortOrder: number;
  metadata?: Record<string, unknown> | null;
  options: ApiMenuItemOption[];
  createdAt: string;
  updatedAt: string;
};

export type ApiMenuCategory = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  heroTitle?: string | null;
  heroSubtitle?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  items: ApiMenuItem[];
};

async function request<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const url = `${API_URL}${path}`;
  const { json, authMode = 'none', ...init } = options;
  const headers = new Headers(init.headers);

  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (authMode !== "none") {
    let token = await getIdToken();
    if (!token) {
      token = await getIdToken(true);
    }

    if (!token) {
      if (authMode === "required") {
        throw new Error("Necesitás iniciar sesión para continuar.");
      }
    } else {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  if (API_KEY) {
    headers.set("x-api-key", API_KEY);
  }

  const response = await fetch(url, {
    ...init,
    headers,
    body: json !== undefined ? JSON.stringify(json) : init.body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`API ${response.status} ${response.statusText}: ${text}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export type ApiPublishLogEntry = {
  id: string;
  publishedAt: string;
  publishedBy: string | null;
  menuVersion?: string | null;
  menuSummary: {
    categories: number;
    products: number;
  };
};

export type ApiPublishMeta = {
  lastMenuVersion?: string | null;
};

export type ApiPublishStatus = {
  history: ApiPublishLogEntry[];
  meta: ApiPublishMeta;
};

export const api = {
  async upsertUser(payload: {
    email: string;
    externalAuthId?: string | null;
    displayName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    termsAcceptedAt?: string | null;
  }) {
    return request<{ id: string }>("/users", {
      method: "POST",
      json: payload,
      authMode: "required",
    });
  },

  async updateUserProfile(
    userId: string,
    payload: {
      firstName?: string;
      lastName?: string;
      displayName?: string;
      phone?: string;
      address?: {
        line1: string;
        line2?: string;
        city?: string;
        province?: string;
        postalCode?: string;
        label?: string;
        notes?: string;
      };
    },
  ) {
    return request(`/users/${userId}/profile`, {
      method: "PATCH",
      json: payload,
      authMode: "required",
    });
  },

  async registerPurchase(userId: string) {
    return request<{ totalPurchases: number; unlockBonus: boolean }>(`/users/${userId}/purchases`, {
      method: "POST",
      authMode: "required",
    });
  },

  async listUsers(params: ListUsersParams = {}) {
    const query = new URLSearchParams();
    if (typeof params.skip === 'number') query.set('skip', String(params.skip));
    if (typeof params.take === 'number') query.set('take', String(params.take));
    if (params.search) query.set('search', params.search);
    if (params.activeOnly) query.set('activeOnly', 'true');

    const search = query.toString();
    return request<{ items: ApiUserListItem[]; total: number; skip: number; take: number }>(
      `/users${search ? `?${search}` : ""}`,
      { authMode: "required" },
    );
  },

  async createOrder(payload: CreateOrderPayload) {
    return request<ApiOrder>("/orders", {
      method: "POST",
      json: payload,
      authMode: "optional",
    });
  },

  async sendOrderEmail(payload: OrderConfirmationEmailPayload) {
    return request<void>("/notifications/order-confirmation", {
      method: "POST",
      json: payload,
      authMode: "optional",
    });
  },

  async listOrders(params: ListOrdersParams = {}) {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (typeof params.skip === 'number') query.set('skip', String(params.skip));
    if (typeof params.take === 'number') query.set('take', String(params.take));
    if (params.userId) query.set('userId', params.userId);

    const search = query.toString();
    return request<{ items: ApiOrder[]; total: number; skip: number; take: number }>(
      `/orders${search ? `?${search}` : ""}`,
      { authMode: "required" },
    );
  },

  async getUserOrders(userId: string, take = 10) {
    return request<ApiOrder[]>(`/orders/user/${userId}?take=${take}`, {
      authMode: "required",
    });
  },

  async getActiveOrder(userId: string, takeMessages = 50) {
    return request<{ order: ApiOrder; messages: ApiOrderMessage[] } | null>(
      `/orders/user/${userId}/active?takeMessages=${takeMessages}`,
      { authMode: 'required' },
    );
  },

  async listOrderMessages(orderId: string, take = 50) {
    return request<ApiOrderMessage[]>(`/orders/${orderId}/messages?take=${take}`, {
      authMode: 'required',
    });
  },

  async createOrderMessage(orderId: string, message: string, context?: string) {
    return request<ApiOrderMessage>(`/orders/${orderId}/messages`, {
      method: 'POST',
      json: { message, context },
      authMode: 'required',
    });
  },

  async confirmOrder(orderId: string) {
    return request<ApiOrder>(`/orders/${orderId}/confirm`, {
      method: 'PATCH',
      authMode: 'required',
    });
  },

  async prepareOrder(orderId: string) {
    return request<ApiOrder>(`/orders/${orderId}/prepare`, {
      method: 'PATCH',
      authMode: 'required',
    });
  },


  async fulfillOrder(orderId: string) {
    return request<ApiOrder>(`/orders/${orderId}/fulfill`, {
      method: 'PATCH',
      authMode: 'required',
    });
  },

  async cancelOrder(orderId: string, reason?: string) {
    return request<ApiOrder>(`/orders/${orderId}/cancel`, {
      method: 'PATCH',
      json: reason ? { reason } : {},
      authMode: 'required',
    });
  },

  async getUserDetail(userId: string) {
    return request<ApiUserDetail>(`/users/${userId}`, {
      authMode: 'required',
    });
  },

  async getUserEngagement(userId: string) {
    return request<ApiUserEngagement>(`/users/${userId}/engagement`, {
      authMode: 'required',
    });
  },

  async listShareCoupons(userId: string) {
    return request<ApiShareCoupon[]>(`/users/${userId}/share-coupons`, {
      authMode: 'required',
    });
  },

  async issueShareCoupons(userId: string) {
    return request<ApiShareCoupon[]>(`/users/${userId}/share-coupons/issue`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  async activateShareCoupon(userId: string, code: string) {
    return request<ApiShareCoupon>(`/users/${userId}/share-coupons/${encodeURIComponent(code)}/activate`, {
      method: 'POST',
      authMode: 'required',
    });
  },

  async listAllShareCoupons(status?: ApiShareCoupon['status']) {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    const search = query.toString();
    return request<ApiShareCoupon[]>(`/users/share-coupons${search ? `?${search}` : ''}`, {
      authMode: 'required',
    });
  },

  async createUserDiscount(userId: string, payload: CreateUserDiscountPayload) {
    return request<ApiDiscountCode>(`/users/${userId}/discounts`, {
      method: 'POST',
      json: payload,
      authMode: 'required',
    });
  },

  async listDiscountCodes(params: { activeOnly?: boolean } = {}) {
    const query = new URLSearchParams();
    if (params.activeOnly) query.set('activeOnly', 'true');
    const search = query.toString();
    return request<ApiDiscountCode[]>(`/users/discount-codes${search ? `?${search}` : ''}`, {
      authMode: 'required',
    });
  },

  menu: {
    listCategories(includeInactive = false) {
      const query = includeInactive ? '?includeInactive=true' : '';
      return request<ApiMenuCategory[]>(`/menu/categories${query}`, { authMode: 'required' });
    },

    createCategory(payload: {
      name: string;
      slug?: string;
      description?: string;
      heroTitle?: string;
      heroSubtitle?: string;
      sortOrder?: number;
      isActive?: boolean;
    }) {
      return request<ApiMenuCategory>(`/menu/categories`, {
        method: 'POST',
        json: payload,
        authMode: 'required',
      });
    },

    updateCategory(
      categoryId: string,
      payload: {
        name?: string;
        slug?: string;
        description?: string;
        heroTitle?: string;
        heroSubtitle?: string;
        sortOrder?: number;
        isActive?: boolean;
      },
    ) {
      return request<ApiMenuCategory>(`/menu/categories/${categoryId}`, {
        method: 'PATCH',
        json: payload,
        authMode: 'required',
      });
    },

    archiveCategory(categoryId: string) {
      return request<ApiMenuCategory>(`/menu/categories/${categoryId}`, {
        method: 'DELETE',
        authMode: 'required',
      });
    },

    listItems(categoryId?: string) {
      const query = categoryId ? `?categoryId=${categoryId}` : '';
      return request<ApiMenuItem[]>(`/menu/items${query}`, { authMode: 'required' });
    },

    createItem(payload: {
      categoryId: string;
      productId?: string;
      slug?: string;
      name: string;
      shortName?: string;
      description?: string;
      imageUrl?: string;
      badgeLabel?: string;
      highlight?: boolean;
      basePrice: number;
      originalPrice?: number;
      isLocked?: boolean;
      requiresSide?: boolean;
      isShareable?: boolean;
      isVisible?: boolean;
      sortOrder?: number;
      metadata?: Record<string, unknown>;
      options?: Array<{
        label: string;
        description?: string;
        priceModifier?: number;
        sortOrder?: number;
        isDefault?: boolean;
      }>;
    }) {
      return request<ApiMenuItem>(`/menu/items`, {
        method: 'POST',
        json: payload,
        authMode: 'required',
      });
    },

    updateItem(
      itemId: string,
      payload: {
        categoryId?: string;
        productId?: string | null;
        slug?: string;
        name?: string;
        shortName?: string | null;
        description?: string | null;
        imageUrl?: string | null;
        badgeLabel?: string | null;
        highlight?: boolean;
        basePrice?: number;
        originalPrice?: number | null;
        isLocked?: boolean;
        requiresSide?: boolean;
        isShareable?: boolean;
        isVisible?: boolean;
        sortOrder?: number;
        metadata?: Record<string, unknown> | null;
        options?: Array<{
          label: string;
          description?: string;
          priceModifier?: number;
          sortOrder?: number;
          isDefault?: boolean;
        }> | null;
      },
    ) {
      return request<ApiMenuItem>(`/menu/items/${itemId}`, {
        method: 'PATCH',
        json: payload,
        authMode: 'required',
      });
    },

    updateItemVisibility(itemId: string, visible: boolean) {
      return request<ApiMenuItem>(`/menu/items/${itemId}/visibility?visible=${visible ? 'true' : 'false'}`, {
        method: 'PATCH',
        authMode: 'required',
      });
    },

    removeItem(itemId: string, hard = false) {
      const query = hard ? '?hard=true' : '';
      return request<{ id: string; removed?: boolean } | ApiMenuItem>(`/menu/items/${itemId}${query}`, {
        method: 'DELETE',
        authMode: 'required',
      });
    },

    getPublicMenu() {
      return request<ApiMenuCategory[]>(`/menu/public`);
    },
  },

  design: {
    getVisualContent() {
      return request<ApiDesignContentDocument>(`/design/content`, {
        authMode: "optional",
      });
    },

    saveVisualContent(payload: ApiDesignContentPayload) {
      return request<ApiDesignContentDocument>(`/design/content`, {
        method: "PUT",
        json: payload,
        authMode: "required",
      });
    },

    getPublishStatus() {
      return request<ApiPublishStatus>(`/design/publish-status`, {
        authMode: "optional",
      });
    },

    updatePublishStatus(payload: { menuVersion: string | null; menuSummary: ApiPublishStatus["history"][number]["menuSummary"] }) {
      return request<ApiPublishStatus>(`/design/publish-status`, {
        method: "PUT",
        json: payload,
        authMode: "required",
      });
    },
  },
};

export type ApiUser = Awaited<ReturnType<typeof api.upsertUser>>;

export type ApiDesignContentData = Record<string, unknown>;

export type ApiDesignContentPayload = {
  data: ApiDesignContentData;
};

export type ApiDesignContentDocument = {
  id?: string;
  data: ApiDesignContentData;
  updatedAt?: string | null;
  updatedBy?: string | null;
};

export type OrderStatus = 'DRAFT' | 'PENDING' | 'PREPARING' | 'CONFIRMED' | 'CANCELLED' | 'FULFILLED';

export type ApiOrderItemSnapshot = {
  id: string;
  productKey?: string | null;
  label: string;
  quantity: number;
  unitPrice: number;
  originalUnitPrice?: number | null;
  discountValue?: number | null;
  lineTotal: number;
  side?: string | null;
  type?: string | null;
};

export type ApiOrderMessage = {
  id: string;
  orderId: string;
  authorType: 'ADMIN' | 'USER' | string;
  authorId?: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
  readAt?: string | null;
};

export type ApiOrder = {
  id: string;
  number: number;
  status: OrderStatus;
  totalGross: number;
  totalNet: number;
  discountTotal: number;
  metadata: OrderMetadata | null;
  whatsappLink?: string | null;
  userId?: string | null;
  createdAt: string;
  updatedAt: string;
  placedAt?: string | null;
  preparingAt?: string | null;
  confirmedAt?: string | null;
  fulfilledAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  note?: string | null;
  normalizedItems: ApiOrderItemSnapshot[];
};

export type ApiShareCoupon = {
  id: string;
  userId: string;
  code: string;
  month: number;
  year: number;
  status: 'ISSUED' | 'ACTIVATED' | 'REDEEMED';
  metadata?: Record<string, unknown> | null;
  activatedAt?: string | null;
  redeemedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    email: string;
    displayName?: string | null;
  } | null;
};

export type OrderMetadata = {
  customer?: {
    name: string;
    email: string;
    phone?: string | null;
  };
  delivery?: {
    addressLine: string;
    notes?: string | null;
  };
  paymentMethod?: string;
  items?: Array<{
    productId?: string | null;
    label: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    side?: string | null;
    type?: string | null;
    metadata?: Record<string, unknown> | null;
  }>;
  notes?: string | null;
  extra?: Record<string, unknown> | null;
  appliedDiscount?: {
    code: string;
    amount: number;
    label?: string | null;
    description?: string | null;
  } | null;
  appliedShareCoupon?: {
    code: string;
    amount: number;
    percentage: number;
    ownerId?: string | null;
    ownerEmail?: string | null;
    ownerDisplayName?: string | null;
  } | null;
};

export type CreateOrderPayload = {
  userId?: string;
  discountCode?: string;
  shareCode?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  delivery: {
    addressLine: string;
    notes?: string;
  };
  paymentMethod: string;
  notes?: string;
  items: Array<{
    productId?: string;
    label: string;
    quantity: number;
    unitPrice: number;
    originalUnitPrice?: number;
    discountValue?: number;
    lineTotal: number;
    side?: string;
    type?: string;
    metadata?: Record<string, unknown>;
  }>;
  totalGross: number;
  totalNet?: number;
  discountTotal?: number;
  whatsappLink?: string;
  metadata?: Record<string, unknown>;
};

export type OrderConfirmationEmailItem = {
  productId?: string;
  label: string;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  side?: string | null;
  type: 'combo' | 'extra';
  originalUnitPrice?: number | null;
  discountValue?: number | null;
};

export type OrderConfirmationEmailPayload = {
  orderId?: string;
  orderNumber?: number;
  orderCode?: string;
  channel: 'guest' | 'registered';
  customer: {
    name: string;
    email: string;
    phone?: string | null;
    addressLine: string;
    paymentMethod: string;
  };
  items: OrderConfirmationEmailItem[];
  totals: {
    subtotal: number;
    subtotalLabel: string;
    discountAmount?: number;
    discountLabel?: string;
    discountDescriptor?: string | null;
    total: number;
    totalLabel: string;
  };
  discount?: {
    code: string;
    label?: string | null;
    description?: string | null;
    amount: number;
    origin?: string | null;
  } | null;
  metadata: {
    acceptedUpsell: boolean;
    guestCheckout: boolean;
    source: 'web-checkout';
    submittedAt: string;
  };
  message: {
    whatsapp: string;
    whatsappUrl: string;
  };
  template?: {
    subject: string;
    html: string;
    text: string;
  };
};

type ListOrdersParams = {
  status?: OrderStatus;
  skip?: number;
  take?: number;
  userId?: string;
};

export type ApiAddress = {
  id: string;
  label: string | null;
  line1: string;
  line2?: string | null;
  city?: string | null;
  province?: string | null;
  postalCode?: string | null;
  notes?: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ApiDiscountRedemption = {
  id: string;
  codeId: string;
  userId?: string | null;
  orderId?: string | null;
  valueApplied: string;
  redeemedAt: string;
  code?: {
    id: string;
    code: string;
    type: string;
  };
  order?: {
    id: string;
    number: number;
    placedAt: string | null;
  } | null;
};

export type ApiDiscountCode = {
  id: string;
  code: string;
  type: string;
  scope: string;
  value: string;
  percentage?: string | null;
  maxRedemptions: number;
  startsAt?: string | null;
  expiresAt?: string | null;
  metadata?: Record<string, unknown> | null;
  redemptions: ApiDiscountRedemption[];
  owner?: {
    id: string;
    email: string;
    displayName?: string | null;
  } | null;
};

export type ApiUserDetail = {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  phone?: string | null;
  addresses: ApiAddress[];
  discountCodesOwned: ApiDiscountCode[];
  discountRedemptions: ApiDiscountRedemption[];
  shareCoupons: ApiShareCoupon[];
  orders?: Array<{
    id: string;
    number: number;
    status: OrderStatus;
    totalGross: number;
    totalNet: number;
    createdAt: string;
    placedAt?: string | null;
  }>;
};

export type ApiUserListItem = {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  phone?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
  addresses: ApiAddress[];
};

export type ListUsersParams = {
  skip?: number;
  take?: number;
  search?: string;
  activeOnly?: boolean;
};

export type CreateUserDiscountPayload = {
  value: number;
  label?: string;
  expiresAt?: string;
};

export type ApiUserEngagement = {
  monthlyOrders: number;
  lifetimeOrders: number;
  lifetimeNetSales: string;
  lastOrderAt: string | null;
  shareEvents: number;
  loyaltyEvents: number;
  referralProfile: unknown;
  discountUsage: number;
  qualifiesForBonus: boolean;
};
