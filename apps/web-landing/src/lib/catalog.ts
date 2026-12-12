import {
  availabilityOptions,
  catalogCategories,
  mobileChipSlugs,
  priceBounds,
  productDetails,
  products,
  sortOptions,
} from "../data/catalog";
import type { TPaginationMeta } from "@ims-erp/common";
import type { CatalogCategory, ProductDetail, ProductSummary, StockStatus } from "../types/catalog";
import { icons, type IconName } from "./icons";
import { templateDetail } from "../data/product-details";
import type { CatalogCategoryInfo, CatalogListQuery, CatalogProductDetail } from "@/api/catalog";
import { catalogIsSample, catalogSource } from "./server/catalog";

/**
 * Catalog query layer. Pages call these functions only, so the local sample can be
 * replaced by ERP-backed implementations without touching components.
 */

export type SortValue = (typeof sortOptions)[number]["value"];

export type CatalogQuery = {
  q: string;
  categories: string[];
  availability: StockStatus[];
  applications: string[];
  minPrice: number | null;
  maxPrice: number | null;
  sort: SortValue;
  page: number;
};

export const PAGE_SIZE = 9;

/**
 * Category slugs are validated by shape, not against the sample list: in live mode the ERP owns
 * the categories, and an ERP-only slug must still filter the catalog (ERP-0333).
 */
const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const availabilityValues = new Set<string>(availabilityOptions.map((a) => a.value));
const sortValues = new Set<string>(sortOptions.map((s) => s.value));

function toInt(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value.replace(/\D/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseCatalogQuery(params: URLSearchParams): CatalogQuery {
  const sort = params.get("sort") ?? "popular";
  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    categories: params
      .getAll("category")
      .filter((c) => c.length <= 120 && CATEGORY_SLUG.test(c))
      .slice(0, 20),
    availability: params.getAll("availability").filter((a): a is StockStatus => availabilityValues.has(a)),
    applications: params.getAll("application"),
    minPrice: toInt(params.get("min")),
    maxPrice: toInt(params.get("max")),
    sort: (sortValues.has(sort) ? sort : "popular") as SortValue,
    page: Math.max(1, toInt(params.get("page")) ?? 1),
  };
}

/** Serialises a query back to a URL, applying `patch` (use `null` to remove a key). */
export function catalogHref(query: CatalogQuery, patch: Partial<Record<keyof CatalogQuery, unknown>> = {}): string {
  const next = { ...query, page: 1, ...patch } as CatalogQuery;
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  next.categories.forEach((c) => params.append("category", c));
  next.availability.forEach((a) => params.append("availability", a));
  next.applications.forEach((a) => params.append("application", a));
  if (next.minPrice !== null) params.set("min", String(next.minPrice));
  if (next.maxPrice !== null) params.set("max", String(next.maxPrice));
  if (next.sort !== "popular") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const search = params.toString();
  return `/products${search ? `?${search}` : ""}`;
}

export type CatalogResult = {
  items: ProductSummary[];
  pagination: TPaginationMeta;
};

/** One page of catalog results from the configured source (sample data or ERP). */
export async function listProducts(query: CatalogQuery): Promise<CatalogResult> {
  return catalogSource.listProducts({ ...query, limit: PAGE_SIZE });
}

const stockLabels: Record<StockStatus, string> = {
  ready: "Ready Stock",
  preorder: "Pre-Order · 3–4 weeks",
  request: "Project pricing",
  out: "Out of Stock",
};

/** First segment of the card specification ("EG-S200 · …" → "EG-S200"), else the name. */
const modelOf = (product: ProductSummary) => product.specs.split("·")[0]?.trim() || product.name;

/**
 * ERP-0333 (WP-1): the product page built from the ERP's Website Listing card — introduction,
 * feature bullets, specification table, photo gallery and datasheet. Empty fields fall back to
 * the card data so a listing with only the basics still renders.
 */
function detailFromErp(source: CatalogProductDetail): ProductDetail {
  const { product } = source;
  const model = modelOf(product);
  const intro = source.summary ?? product.specs;
  const specs = [{ label: "Model", value: model }, ...source.specTable].map((row, index) => ({
    ...row,
    // The mobile card shows the first rows only.
    mobile: index < 6,
  }));
  return {
    slug: product.slug,
    eyebrow: product.category,
    model,
    summary: intro,
    stockLabel: stockLabels[product.stock],
    bestSeller: product.featured,
    priceUnit: product.price === null ? "· project pricing" : "· excl. PPN 11%",
    mobilePriceUnit: product.price === null ? "" : "excl. PPN",
    priceNote: "Tiered volume pricing coming soon — ask for a project quotation",
    mobilePriceNote: "Tiered pricing coming soon",
    options: [],
    gallery: source.gallery.length ? source.gallery.map((image) => image.url) : [product.image],
    overviewTitle: product.name,
    overview: intro,
    mobileOverview: intro,
    features: source.features.map((feature) => ({
      icon: "badge-check",
      title: feature,
      description: "",
      mobileTitle: feature,
      mobileDescription: "",
    })),
    specs: source.specTable.length ? specs : [],
    datasheetUrl: source.datasheetUrl ?? undefined,
    related: source.related.map((p) => p.slug),
  };
}

export type ProductPage = { summary: ProductSummary; detail?: ProductDetail; related: ProductSummary[] };

/**
 * Product page data. Live (ERP) mode reads everything from the ERP (WP-6); demo mode keeps the
 * designed sample content of `data/product-details.ts`.
 */
export async function getProduct(slug: string): Promise<ProductPage | null> {
  const source = await catalogSource.getProductDetail(slug);
  if (!source) return null;
  const summary = source.product;
  if (!catalogIsSample) return { summary, detail: detailFromErp(source), related: source.related };
  const related = source.related.map((p) => p.slug);
  const detail = productDetails[slug] ?? templateDetail(summary, stockLabels[summary.stock], related);
  return { summary, detail, related: detail?.related.length ? await getProductsBySlugs(detail.related) : source.related };
}

/** Live products by slug (RFQ and cart validation): one catalog read per slug. */
export async function getProductsBySlugs(slugs: string[]): Promise<ProductSummary[]> {
  const unique = [...new Set(slugs)];
  const found = await Promise.all(unique.map((slug) => catalogSource.getProduct(slug)));
  return found.filter((p): p is ProductSummary => p !== null);
}

/**
 * Hand-picked sample products of the prerendered marketing pages (projects, solutions). Static on
 * purpose: those pages are built without the ERP; live product data stays on the catalog pages.
 */
export function getCuratedProducts(slugs: string[]): ProductSummary[] {
  return slugs.map((slug) => products.find((p) => p.slug === slug)).filter((p) => p !== undefined);
}

/** ERP-0333 (WP-3): products marked "Unggulan"; the most popular ones when none is marked. */
export async function getFeaturedProducts(limit = 4): Promise<ProductSummary[]> {
  const base = { ...emptyQuery, limit };
  const featured = await catalogSource.listProducts({ ...base, featured: true });
  if (featured.items.length) return featured.items;
  return (await catalogSource.listProducts(base)).items;
}

/**
 * Category list of the catalog chips, filters and toolbar. Live mode reads the ERP's categories
 * (name, short name, icon; ERP-0333 WP-3) so an ERP-only category is filterable; demo mode keeps
 * the designed sample list. Unknown icon names fall back to a tag.
 */
export async function getCatalogCategories(): Promise<CatalogCategory[]> {
  if (catalogIsSample) return catalogCategories;
  return (await catalogSource.listCategories()).map((c) => ({
    slug: c.slug,
    name: c.name,
    chipLabel: c.shortName || c.name,
    icon: c.icon && c.icon in icons ? (c.icon as IconName) : "tag",
    image: c.image ?? undefined,
    productCount: c.productCount,
  }));
}

/** Slugs of the mobile chip row: the designed subset in demo mode, the first four otherwise. */
export function mobileChipCategories(categories: CatalogCategory[]): CatalogCategory[] {
  return catalogIsSample ? categories.filter((c) => mobileChipSlugs.includes(c.slug)) : categories.slice(0, 4);
}

/** Categories with published products, from the configured source (sample or ERP). */
export async function listCategories(): Promise<CatalogCategoryInfo[]> {
  return catalogSource.listCategories();
}

/** Minimal product data the cart & checkout render in the browser (prices are re-checked on the server). */
export type ClientProduct = Pick<ProductSummary, "slug" | "name" | "category" | "specs" | "price" | "stock" | "image">;

const CLIENT_PAGE = 60;

export async function getClientCatalog(): Promise<ClientProduct[]> {
  const all: ProductSummary[] = [];
  for (let page = 1; ; page++) {
    const result = await catalogSource.listProducts({ ...emptyQuery, page, limit: CLIENT_PAGE });
    all.push(...result.items);
    if (page >= result.pagination.totalPages) break;
  }
  return all.map(({ slug, name, category, specs, price, stock, image }) => ({ slug, name, category, specs, price, stock, image }));
}

const emptyQuery = {
  q: "",
  categories: [],
  availability: [],
  applications: [],
  minPrice: null,
  maxPrice: null,
  sort: "popular",
  page: 1,
} satisfies Omit<CatalogListQuery, "limit">;

export type CatalogFacets = {
  total: number;
  categories: Record<string, number>;
  availability: Record<string, number>;
};

/** Catalog-wide counts for the hero copy and filter lists. */
export async function getCatalogFacets(): Promise<CatalogFacets> {
  return catalogSource.getFacets();
}

export { catalogCategories, availabilityOptions, priceBounds, sortOptions };
