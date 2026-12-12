import type { TPaginationMeta } from "@ims-erp/common";
import { z } from "zod";
import { ApiError, createApiClient, type ApiClientOptions } from "./client";
import type { Money } from "./money";
import { parseOrThrow } from "./contract-schemas";

/**
 * Public catalog contract (apps/web-landing): products, categories, stock, pricing, software
 * solutions, search and server-side cart pricing. Read-only, served with the website's
 * service token. Paths come from `CatalogRoutes` once the ERP team publishes them —
 * nothing is hard-coded here, and unmapped operations throw CatalogNotConfiguredError.
 */

export type CatalogStockStatus = "ready" | "preorder" | "request" | "out";
export type CatalogSort = "popular" | "newest" | "price-asc" | "price-desc";

/** Card-level product as rendered by the catalog, search and cart. */
export type CatalogProduct = {
  slug: string;
  name: string;
  categorySlug: string;
  category: string;
  shortCategory: string;
  specs: string;
  stock: CatalogStockStatus;
  priceCaption: string;
  /** IDR list price; `null` = project pricing (RFQ). */
  price: Money | null;
  /** ERP-0333 (WP-3): marked "Unggulan" in the ERP; listed on the home page. Ratings are not shown (WP-2). */
  featured: boolean;
  applications: string[];
  popularity: number;
  listedAt: string;
  image?: string;
};

export type CatalogListQuery = {
  q: string;
  categories: string[];
  availability: CatalogStockStatus[];
  applications: string[];
  minPrice: number | null;
  maxPrice: number | null;
  sort: CatalogSort;
  page: number;
  /** Rows per page: limit of the shared pagination contract (@ims-erp/common). */
  limit: number;
  /** ERP-0333 (WP-3): `true` keeps only the featured products (home page). */
  featured?: boolean;
};

/** ERP-0333 (WP-1, WP-5): everything the product page shows, filled in the ERP's Website Listing card. */
export type CatalogProductDetail = {
  product: CatalogProduct;
  /** Introduction; `null` falls back to the card specification. */
  summary: string | null;
  features: string[];
  specTable: { label: string; value: string }[];
  /** Product photos, cover first; empty = the card image only. */
  gallery: { url: string; caption: string | null }[];
  datasheetUrl: string | null;
  /** Up to four published products of the same category. */
  related: CatalogProduct[];
};

/** One page of products; `pagination` is the shared `TPaginationMeta` contract (`@ims-erp/common`). */
export type CatalogPage = { items: CatalogProduct[]; pagination: TPaginationMeta };

/**
 * A category with published products. `shortName`, `icon` and `image` are set in the ERP's
 * product category form (ERP-0333, WP-3); `icon` is a Lucide name the website maps itself.
 */
export type CatalogCategoryInfo = {
  slug: string;
  name: string;
  productCount: number;
  shortName?: string | null;
  icon?: string | null;
  image?: string | null;
};

export type CatalogFacetCounts = { total: number; categories: Record<string, number>; availability: Record<string, number> };

export type StockLevel = { slug: string; status: CatalogStockStatus; quantity?: number; leadTimeLabel?: string };

export type PriceQuote = { slug: string; price: Money | null; currency: "IDR"; tiers?: { minQuantity: number; price: Money }[] };

export type SoftwareSolutionInfo = { slug: string; name: string; description: string; tags: string[] };

export type CatalogSearchResult = {
  products: Pick<CatalogProduct, "slug" | "name" | "category" | "price" | "image">[];
  categories: CatalogCategoryInfo[];
  solutions: SoftwareSolutionInfo[];
};

export type CartLineInput = { productSlug: string; quantity: number; options?: Record<string, string> };
export type PricedCart = {
  lines: { productSlug: string; quantity: number; unitPrice: Money | null; lineTotal: Money; available: boolean }[];
  subtotal: Money;
};

export interface CatalogSource {
  listProducts(query: CatalogListQuery): Promise<CatalogPage>;
  getProduct(slug: string): Promise<CatalogProduct | null>;
  getProductDetail(slug: string): Promise<CatalogProductDetail | null>;
  listCategories(): Promise<CatalogCategoryInfo[]>;
  getFacets(): Promise<CatalogFacetCounts>;
  getStock(slugs: string[]): Promise<StockLevel[]>;
  getPricing(slugs: string[]): Promise<PriceQuote[]>;
  listSolutions(): Promise<SoftwareSolutionInfo[]>;
  search(q: string, limit: number): Promise<CatalogSearchResult>;
  priceCart(lines: CartLineInput[]): Promise<PricedCart>;
}

export type CatalogRoutes = Partial<Record<keyof CatalogSource, string>>;

export class CatalogNotConfiguredError extends Error {
  constructor(operation: string) {
    super(`ERP route for "${operation}" is not configured.`);
    this.name = "CatalogNotConfiguredError";
  }
}

/** Rendered in `src`/`href`; only https or root-relative paths are accepted. */
const safeSrc = z
  .string()
  .max(2000)
  .refine((v) => (v.startsWith("/") ? !v.startsWith("//") : v.startsWith("https://")), "must be https or root-relative");

const productSchema = z.object({
  slug: z.string().min(1).max(120),
  name: z.string().max(200),
  categorySlug: z.string().max(120),
  category: z.string().max(120),
  shortCategory: z.string().max(120),
  specs: z.string().max(400),
  stock: z.enum(["ready", "preorder", "request", "out"]),
  priceCaption: z.string().max(120),
  price: z.number().nonnegative().nullable(),
  featured: z.boolean(),
  applications: z.array(z.string().max(80)),
  popularity: z.number(),
  listedAt: z.string().max(40),
  // Rendered in <img src>; only https or root-relative paths are accepted.
  image: safeSrc.optional(),
}) satisfies z.ZodType<CatalogProduct>;

const detailSchema = z.object({
  product: productSchema,
  summary: z.string().max(4000).nullable(),
  features: z.array(z.string().max(200)).max(20),
  specTable: z.array(z.object({ label: z.string().max(80), value: z.string().max(300) })).max(40),
  gallery: z.array(z.object({ url: safeSrc, caption: z.string().max(200).nullable() })).max(30),
  datasheetUrl: safeSrc.nullable(),
  related: z.array(productSchema).max(12),
}) satisfies z.ZodType<CatalogProductDetail>;

const stockStatus = z.enum(["ready", "preorder", "request", "out"]);
const money = z.number().nonnegative();
const counts = z.record(z.string(), z.number().int().nonnegative());

const facetsSchema = z.object({ total: z.number().int().nonnegative(), categories: counts, availability: counts }) satisfies z.ZodType<CatalogFacetCounts>;

const stockSchema = z.array(
  z.object({
    slug: z.string().max(120),
    status: stockStatus,
    quantity: z.number().int().nonnegative().optional(),
    leadTimeLabel: z.string().max(60).optional(),
  }),
) satisfies z.ZodType<StockLevel[]>;

const pricingSchema = z.array(
  z.object({
    slug: z.string().max(120),
    price: money.nullable(),
    currency: z.literal("IDR"),
    tiers: z.array(z.object({ minQuantity: z.number().int().positive(), price: money })).optional(),
  }),
) satisfies z.ZodType<PriceQuote[]>;

const solutionSchema = z.object({
  slug: z.string().max(120),
  name: z.string().max(200),
  description: z.string().max(4000),
  tags: z.array(z.string().max(80)),
});
const solutionsSchema = z.array(solutionSchema) satisfies z.ZodType<SoftwareSolutionInfo[]>;

const pricedCartSchema = z.object({
  lines: z.array(
    z.object({ productSlug: z.string().max(120), quantity: z.number().int().positive(), unitPrice: money.nullable(), lineTotal: money, available: z.boolean() }),
  ),
  subtotal: money,
}) satisfies z.ZodType<PricedCart>;

const categoriesSchema = z.array(
  z.object({
    slug: z.string().min(1).max(120),
    name: z.string().max(120),
    productCount: z.number().int().nonnegative(),
    shortName: z.string().max(120).nullable().optional(),
    icon: z.string().max(40).nullable().optional(),
    image: safeSrc.nullable().optional(),
  }),
) satisfies z.ZodType<CatalogCategoryInfo[]>;

const searchSchema = z.object({
  products: z.array(
    z.object({ slug: z.string().max(120), name: z.string().max(200), category: z.string().max(120), price: money.nullable(), image: safeSrc.optional() }),
  ),
  categories: categoriesSchema,
  solutions: solutionsSchema,
}) satisfies z.ZodType<CatalogSearchResult>;

const pageSchema = z.object({
  items: z.array(productSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }) satisfies z.ZodType<TPaginationMeta>,
}) satisfies z.ZodType<CatalogPage>;

export type ErpCatalogConfig = {
  baseUrl: string;
  routes: CatalogRoutes;
  token?: string;
  fetcher?: typeof fetch;
} & Pick<ApiClientOptions, "timeoutMs" | "retries" | "unwrap" | "defaultHeaders">;

export function createErpCatalogSource(config: ErpCatalogConfig): CatalogSource {
  const base = new URL(config.baseUrl);
  if (base.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(base.hostname)) {
    throw new Error("ERP base URL must use https.");
  }
  for (const [op, template] of Object.entries(config.routes)) {
    if (template && (!template.startsWith("/") || template.startsWith("//") || template.includes("://") || template.includes(".."))) {
      throw new Error(`ERP route "${op}" must be a relative path starting with "/".`);
    }
  }
  const client = createApiClient({
    baseUrl: config.baseUrl,
    token: config.token,
    fetcher: config.fetcher,
    timeoutMs: config.timeoutMs,
    retries: config.retries,
    unwrap: config.unwrap,
    defaultHeaders: config.defaultHeaders,
  });
  const path = (op: keyof CatalogSource, params: Record<string, string> = {}) => {
    const template = config.routes[op];
    if (!template) throw new CatalogNotConfiguredError(op);
    return template.replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(params[key] ?? ""));
  };

  return {
    async listProducts(query) {
      const body = await client.get(path("listProducts"), {
        query: {
          q: query.q || undefined,
          category: query.categories,
          availability: query.availability,
          application: query.applications,
          min: query.minPrice,
          max: query.maxPrice,
          sort: query.sort,
          page: query.page,
          limit: query.limit,
          featured: query.featured ? "true" : undefined,
        },
      });
      return parseOrThrow("listProducts", pageSchema, body);
    },
    async getProduct(slug) {
      try {
        return parseOrThrow("getProduct", productSchema, await client.get(path("getProduct", { slug })));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    async getProductDetail(slug) {
      try {
        return parseOrThrow("getProductDetail", detailSchema, await client.get(path("getProductDetail", { slug })));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    async listCategories() {
      return parseOrThrow("listCategories", categoriesSchema, await client.get(path("listCategories")));
    },
    // `async` so an unmapped route rejects instead of throwing synchronously.
    // ERP-0333: every catalog operation is validated against the contract (`async` so an
    // unmapped route rejects instead of throwing synchronously).
    getFacets: async () => parseOrThrow("getFacets", facetsSchema, await client.get(path("getFacets"))),
    getStock: async (slugs) =>
      parseOrThrow("getStock", stockSchema, await client.get(path("getStock"), { query: { slug: slugs } })),
    getPricing: async (slugs) =>
      parseOrThrow("getPricing", pricingSchema, await client.get(path("getPricing"), { query: { slug: slugs } })),
    listSolutions: async () => parseOrThrow("listSolutions", solutionsSchema, await client.get(path("listSolutions"))),
    search: async (q, limit) =>
      parseOrThrow("search", searchSchema, await client.get(path("search"), { query: { q, limit } })),
    priceCart: async (lines) => parseOrThrow("priceCart", pricedCartSchema, await client.post(path("priceCart"), { lines })),
  };
}
