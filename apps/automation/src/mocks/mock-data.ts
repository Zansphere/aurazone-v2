/**
 * ==============================================================================
 * AuraZone v2 - Mock Data Repository
 * Location: apps/automation/src/mocks/mock-data.ts
 *
 * Provides realistic, schema-compliant mock data for Web UI automation.
 * Using mock network responses ensures:
 * 1. Zero mutations/pollution to the live PostgreSQL database.
 * 2. Instant sub-millisecond responses without backend dependencies.
 * 3. Deterministic edge-case simulation (e.g. empty states, out-of-stock).
 * ==============================================================================
 */

export const mockStores = [
  {
    id: "store-mock-1",
    name: "Aura Shoes",
    slug: "shoes",
    description: "Premium footwear for all occasions.",
    accentColor: "#10B981",
    logoUrl: "https://ui-avatars.com/api/?name=AS&background=10B981&color=fff",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "store-mock-2",
    name: "Aura Fashion",
    slug: "fashion",
    description: "Trendy apparel and accessories.",
    accentColor: "#3B82F6",
    logoUrl: "https://ui-avatars.com/api/?name=AF&background=3B82F6&color=fff",
    sortOrder: 2,
    isActive: true,
  },
];

export const mockCategories = [
  {
    id: "cat-mock-1",
    name: "Sneakers",
    slug: "sneakers",
    storeId: "store-mock-1",
    imageUrl: "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?q=80&w=400",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "cat-mock-2",
    name: "Formal Shoes",
    slug: "formal-shoes",
    storeId: "store-mock-1",
    imageUrl: "https://images.unsplash.com/photo-1614252369475-531eba835eb1?q=80&w=400",
    sortOrder: 2,
    isActive: true,
  },
  {
    id: "cat-mock-3",
    name: "T-Shirts",
    slug: "tshirts",
    storeId: "store-mock-2",
    imageUrl: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?q=80&w=400",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "cat-mock-4",
    name: "Jeans",
    slug: "jeans",
    storeId: "store-mock-2",
    imageUrl: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=400",
    sortOrder: 2,
    isActive: true,
  },
];

export const mockProducts = [
  {
    id: "prod-mock-1",
    name: "Pro Running Sneakers",
    slug: "pro-running-sneakers",
    description: "Lightweight and durable running shoes with responsive cushioning.",
    storeId: "store-mock-1",
    categoryId: "cat-mock-1",
    brand: "AuraRun",
    isPublished: true,
    isFeatured: true,
    price: 3499,
    compareAtPrice: 4999,
    stockQuantity: 25,
    images: [
      { id: "img-1", url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600", alt: "Pro Running Sneakers" },
    ],
    variants: [
      {
        id: "var-1",
        sku: "SHOE-RN-B-9",
        price: 3499,
        compareAtPrice: 4999,
        stockQuantity: 25,
        inventory: { quantity: 25 },
        images: [{ url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600" }],
        attributes: [{ key: "Size (UK)", value: "9" }, { key: "Color", value: "#111827" }],
      },
    ],
  },
  {
    id: "prod-mock-2",
    name: "Classic White T-Shirt",
    slug: "classic-white-tshirt",
    description: "A comfortable and versatile classic white t-shirt made from 100% premium cotton.",
    storeId: "store-mock-2",
    categoryId: "cat-mock-3",
    brand: "Aura Basics",
    isPublished: true,
    isFeatured: true,
    price: 799,
    compareAtPrice: 999,
    stockQuantity: 50,
    images: [
      { id: "img-2", url: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?q=80&w=600", alt: "Classic White T-Shirt" },
    ],
    variants: [
      {
        id: "var-2",
        sku: "FASH-TS-W-M",
        price: 799,
        compareAtPrice: 999,
        stockQuantity: 50,
        inventory: { quantity: 50 },
        images: [{ url: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?q=80&w=600" }],
        attributes: [{ key: "Size", value: "M" }, { key: "Color", value: "#FFFFFF" }],
      },
    ],
  },
  {
    id: "prod-mock-3",
    name: "Slim Fit Denim Jeans",
    slug: "slim-fit-denim-jeans",
    description: "Premium quality slim fit blue denim jeans with stretch comfort.",
    storeId: "store-mock-2",
    categoryId: "cat-mock-4",
    brand: "DenimCo",
    isPublished: true,
    isFeatured: false,
    price: 1999,
    compareAtPrice: 2499,
    stockQuantity: 40,
    images: [
      { id: "img-3", url: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=600", alt: "Slim Fit Denim Jeans" },
    ],
    variants: [
      {
        id: "var-3",
        sku: "FASH-JN-B-32",
        price: 1999,
        compareAtPrice: 2499,
        stockQuantity: 40,
        inventory: { quantity: 40 },
        images: [{ url: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=600" }],
        attributes: [{ key: "Size", value: "32" }, { key: "Color", value: "#1E3A5F" }],
      },
    ],
  },
  {
    id: "prod-mock-4",
    name: "Limited Edition Leather Oxfords",
    slug: "leather-oxfords-out-of-stock",
    description: "Handcrafted Italian leather oxfords.",
    storeId: "store-mock-1",
    categoryId: "cat-mock-2",
    brand: "Gentlemen's Co",
    isPublished: true,
    isFeatured: false,
    price: 4599,
    compareAtPrice: 5999,
    stockQuantity: 0, // Explicitly out of stock for TC-AZ-154 & TC-AZ-195
    images: [
      { id: "img-4", url: "https://images.unsplash.com/photo-1614252369475-531eba835eb1?q=80&w=600", alt: "Leather Oxfords" },
    ],
    variants: [
      {
        id: "var-4",
        sku: "SHOE-OX-OOS",
        price: 4599,
        stockQuantity: 0,
        inventory: { quantity: 0 },
        images: [{ url: "https://images.unsplash.com/photo-1614252369475-531eba835eb1?q=80&w=600" }],
        attributes: [{ key: "Size (UK)", value: "8" }],
      },
    ],
  },
];

export const mockStorefront = [
  {
    id: "sec-1",
    type: "HERO_BANNER",
    sortOrder: 1,
    isActive: true,
    content: {
      title: "Step Into Premium Comfort",
      subtitle: "Discover the latest shoes & apparel collections",
      ctaText: "Shop Now",
      ctaLink: "/products",
      imageUrl: "https://images.unsplash.com/photo-1556906781-9a412961c28c?q=80&w=1200",
    },
  },
  {
    id: "sec-2",
    type: "PRODUCT_CAROUSEL",
    sortOrder: 2,
    isActive: true,
    content: {
      title: "Featured Products",
      category: "all",
      limit: 6,
    },
  },
];

export const mockCustomerUser = {
  id: "user-cust-mock",
  fullName: "Arjun Patel",
  email: "arjun.patel@example.com",
  role: "CUSTOMER",
  phone: "+91 9800000000",
  isActive: true,
  isEmailVerified: new Date().toISOString(),
};

export const mockSuperAdminUser = {
  id: "user-admin-mock",
  fullName: "AuraZone Admin",
  email: "admin@aurazone.com",
  role: "SUPER_ADMIN",
  isActive: true,
};

export const mockStoreManagerUser = {
  id: "user-manager-mock",
  fullName: "Store Manager",
  email: "manager@aurazone.com",
  role: "STORE_MANAGER",
  isActive: true,
};

export const mockCart = {
  id: "cart-mock-1",
  userId: "user-cust-mock",
  status: "ACTIVE",
  itemCount: 1,
  totalQuantity: 1,
  items: [
    {
      id: "item-mock-1",
      cartId: "cart-mock-1",
      productId: "prod-mock-1",
      product: mockProducts[0],
      variantId: "var-1",
      variant: {
        id: "var-1",
        sku: "SHOE-RN-B-9",
        price: 3499,
        stockQuantity: 25,
        inventory: { quantity: 25 },
        product: mockProducts[0],
        images: [{ url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=600" }],
        attributes: [{ key: "Size (UK)", value: "9" }, { key: "Color", value: "#111827" }],
      },
      quantity: 1,
      unitPrice: 3499,
      totalPrice: 3499,
      isAvailable: true,
    },
  ],
  subtotal: 3499,
  discount: 0,
  tax: 0,
  total: 3499,
  hasUnavailableItems: false,
  canCheckout: true,
};

export const mockEmptyCart = {
  id: "cart-mock-empty",
  userId: "user-cust-mock",
  status: "ACTIVE",
  itemCount: 0,
  totalQuantity: 0,
  items: [],
  subtotal: 0,
  discount: 0,
  tax: 0,
  total: 0,
  hasUnavailableItems: false,
  canCheckout: false,
};

export const mockCustomerAddresses = [
  {
    id: "addr-mock-1",
    name: "Arjun Patel",
    phone: "9876543210",
    addressLine1: "Flat 402, Green Heights",
    addressLine2: "Opp. City Mall",
    city: "Mumbai",
    state: "Maharashtra",
    postalCode: "400001",
    country: "India",
    isDefault: true,
  },
];

export const mockOrders = [
  {
    id: "order-mock-1",
    orderNumber: "AZ-2026-MOCK-001",
    trackingToken: "mock-track-token-1",
    userId: "user-cust-mock",
    customerName: "Arjun Patel",
    customerEmail: "arjun.patel@example.com",
    status: "CONFIRMED",
    paymentStatus: "COMPLETED",
    paymentMethod: "COD",
    totalAmount: 3499,
    createdAt: new Date().toISOString(),
    items: [
      {
        id: "order-item-1",
        productId: "prod-mock-1",
        productName: "Pro Running Sneakers",
        quantity: 1,
        unitPrice: 3499,
        subtotal: 3499,
        totalPrice: 3499,
      },
    ],
    address: {
      name: "Arjun Patel",
      phone: "9876543210",
      addressLine1: "Flat 402, Green Heights",
      city: "Mumbai",
      state: "Maharashtra",
      postalCode: "400001",
    },
    shipments: [
      {
        id: "shipment-1",
        trackingNumber: "TRK-IND-998811",
        carrier: "BlueDart Express",
        status: "DISPATCHED",
      },
    ],
  },
  {
    id: "order-mock-2",
    orderNumber: "AZ-2026-MOCK-002",
    trackingToken: "mock-track-token-2",
    userId: "user-cust-mock",
    customerName: "Arjun Patel",
    customerEmail: "arjun.patel@example.com",
    status: "PROCESSING",
    paymentStatus: "PENDING",
    paymentMethod: "COD",
    totalAmount: 999,
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    items: [
      {
        id: "order-item-2",
        productId: "prod-mock-2",
        productName: "Classic Cotton T-Shirt",
        quantity: 1,
        unitPrice: 999,
        subtotal: 999,
        totalPrice: 999,
      },
    ],
    address: {
      name: "Arjun Patel",
      phone: "9876543210",
      addressLine1: "Flat 402, Green Heights",
      city: "Mumbai",
      state: "Maharashtra",
      postalCode: "400001",
    },
  },
  {
    id: "order-mock-3",
    orderNumber: "AZ-2026-MOCK-003",
    trackingToken: "mock-track-token-3",
    userId: "user-cust-mock",
    customerName: "Arjun Patel",
    customerEmail: "arjun.patel@example.com",
    status: "DELIVERED",
    paymentStatus: "COMPLETED",
    paymentMethod: "RAZORPAY",
    totalAmount: 2499,
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    items: [
      {
        id: "order-item-3",
        productId: "prod-mock-3",
        productName: "Slim Fit Stretch Jeans",
        quantity: 1,
        unitPrice: 2499,
        subtotal: 2499,
        totalPrice: 2499,
      },
    ],
    address: {
      name: "Arjun Patel",
      phone: "9876543210",
      addressLine1: "Flat 402, Green Heights",
      city: "Mumbai",
      state: "Maharashtra",
      postalCode: "400001",
    },
  },
];

export const mockAdminMetrics = {
  totalRevenue: 245000,
  totalOrders: 64,
  totalProducts: 12,
  totalCustomers: 18,
  lowStockItems: 1,
  recentOrders: mockOrders,
};

