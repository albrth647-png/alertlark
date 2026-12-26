export interface NormalizedVariant {
  id: string;
  sku: string | null;
  price: string | null;
  stock: number | null;
}

export interface NormalizedProduct {
  id: string;
  title: string;
  price: string | null;
  currency: string | null;
  stock: number | null;
  variants: NormalizedVariant[];
}

export function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function toStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

export function normalizeShopifyProduct(raw: unknown): NormalizedProduct {
  const r = (raw ?? {}) as Record<string, unknown>;
  const variants = Array.isArray(r.variants) ? (r.variants as unknown[]) : [];
  const normalizedVariants: NormalizedVariant[] = variants.map((item) => {
    const variant = (item ?? {}) as Record<string, unknown>;
    return {
      id: String(variant.id ?? ''),
      sku: toStringOrNull(variant.sku),
      price: toStringOrNull(variant.price),
      stock: toNumberOrNull(variant.inventory_quantity ?? variant.available),
    };
  });
  const firstVariant = (variants[0] ?? {}) as Record<string, unknown>;
  const presentment = Array.isArray(r.presentment_prices)
    ? (r.presentment_prices as unknown[])
    : [];
  const firstPresentment = (presentment[0] ?? {}) as Record<string, unknown>;
  const firstPresentmentPrice = (firstPresentment.price ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id ?? ''),
    title: String(r.title ?? r.name ?? ''),
    price: toStringOrNull(firstVariant.price ?? r.price),
    currency: toStringOrNull(r.currency ?? firstPresentmentPrice.currency_code),
    stock: toNumberOrNull(r.total_inventory ?? r.inventory_quantity),
    variants: normalizedVariants,
  };
}

export function normalizeWooProduct(raw: unknown): NormalizedProduct {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id ?? ''),
    title: String(r.name ?? r.title ?? ''),
    price: toStringOrNull(r.price ?? r.regular_price),
    currency: null,
    stock: toNumberOrNull(r.stock_quantity),
    variants: [],
  };
}

export function serializeProducts(products: NormalizedProduct[]): string {
  const sorted = [...products].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(sorted);
}

export function serializeNormalized(value: unknown): string {
  return JSON.stringify(value);
}
