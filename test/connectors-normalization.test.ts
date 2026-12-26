import { describe, expect, it } from 'vitest';
import {
  normalizeShopifyProduct,
  normalizeWooProduct,
  serializeProducts,
} from '../src/modules/connectors/normalization';

describe('connectors normalization', () => {
  it('normalizes shopify product with variants', () => {
    const product = normalizeShopifyProduct({
      id: 1,
      title: 'Widget',
      variants: [{ id: 10, price: '9.99', inventory_quantity: 5, sku: 'W-1' }],
      total_inventory: 5,
    });
    expect(product.title).toBe('Widget');
    expect(product.price).toBe('9.99');
    expect(product.variants[0]?.sku).toBe('W-1');
  });

  it('normalizes woo product', () => {
    const product = normalizeWooProduct({ id: 7, name: 'Tee', price: '12.00', stock_quantity: 3 });
    expect(product.title).toBe('Tee');
    expect(product.stock).toBe(3);
  });

  it('serializes products deterministically', () => {
    const a = normalizeShopifyProduct({ id: 2, title: 'B' });
    const b = normalizeShopifyProduct({ id: 1, title: 'A' });
    const serialized = serializeProducts([a, b]);
    expect(serialized.indexOf('"id":"1"')).toBeLessThan(serialized.indexOf('"id":"2"'));
  });
});
