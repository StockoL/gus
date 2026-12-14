/**
 * Products and suppliers (W5.4; F2-Q2). Products are always workplace
 * material (DECISION 72): what a kitchen buys. A product belongs to one
 * ingredient for good (dish lines and formulation lines that name it rely on
 * that: dish-line rule 2), and may name a supplier. Suppliers are readable and
 * editable records linked to products; no procurement administration: cut-off,
 * minimum order and delivery days are kept as they are, not edited here.
 * Prices are kept and never shown (D152; Mep DECISION 54).
 *
 * Tap counts: new product from an ingredient's page 3 (New product…, fill in,
 * Add); edit 3 (Edit…, change, Save); new supplier from the Library 3.
 */

import { isAllergenCode, type AllergenCode } from '../domain/allergens/allergens';
import { createRecord, updateRecord } from './records';
import type { GusDatabase, Product, Supplier } from './schema';

export class ProductError extends Error {}

export type ProductFields = Pick<Product, 'kitchenId' | 'supplierId' | 'brand' | 'pack' | 'contains' | 'mayContain' | 'checkedOn'>;

function cleanAllergens(codes: readonly AllergenCode[]): AllergenCode[] {
  if (codes.some((c) => !isAllergenCode(c))) throw new ProductError('That isn’t one of the 14 allergens.');
  return [...new Set(codes)];
}

async function checkLinks(db: GusDatabase, fields: Partial<ProductFields>): Promise<void> {
  if (fields.kitchenId) {
    const kitchen = await db.kitchens.get(fields.kitchenId);
    if (!kitchen || kitchen.deletedAt) throw new ProductError('That kitchen no longer exists.');
  }
  if (fields.supplierId) {
    const supplier = await db.suppliers.get(fields.supplierId);
    if (!supplier || supplier.deletedAt) throw new ProductError('That supplier no longer exists.');
  }
  if (fields.pack && !(fields.pack.amount > 0 && fields.pack.unit.trim())) throw new ProductError('A pack needs an amount of more than 0 and a unit.');
}

function clean(fields: Partial<ProductFields>): Partial<ProductFields> {
  return {
    ...fields,
    ...(fields.brand !== undefined ? { brand: fields.brand.trim() } : {}),
    ...(fields.contains ? { contains: cleanAllergens(fields.contains) } : {}),
    ...(fields.mayContain ? { mayContain: cleanAllergens(fields.mayContain) } : {}),
    ...(fields.pack ? { pack: { amount: fields.pack.amount, unit: fields.pack.unit.trim() } } : {}),
  };
}

/** A new product of an ingredient (never of an archived one: that's a new reference). */
export async function createProduct(db: GusDatabase, ingredientId: string, fields: ProductFields): Promise<string> {
  const next = clean(fields) as ProductFields;
  return db.transaction(async (db) => {
    const ingredient = await db.ingredients.get(ingredientId);
    if (!ingredient || ingredient.deletedAt) throw new ProductError('That ingredient no longer exists.');
    if (ingredient.archivedAt) throw new ProductError('That ingredient is archived. Restore it before adding a product.');
    await checkLinks(db, next);
    if (next.supplierId && (await db.suppliers.get(next.supplierId))?.archivedAt) throw new ProductError('That supplier is archived.');
    return createRecord<Product>(db, 'products', { ingredientId, ...next, labelPhotoId: null, price: null, priceDate: null, archivedAt: null });
  });
}

export async function updateProduct(db: GusDatabase, productId: string, fields: Partial<ProductFields>): Promise<void> {
  const next = clean(fields);
  await db.transaction(async (db) => {
    const product = await db.products.get(productId);
    if (!product || product.deletedAt) throw new ProductError('That product no longer exists.');
    await checkLinks(db, next);
    // A newly named supplier can't be an archived one; one already named stays.
    if (next.supplierId && next.supplierId !== product.supplierId && (await db.suppliers.get(next.supplierId))?.archivedAt) throw new ProductError('That supplier is archived.');
    const changed = Object.entries(next).some(([key, value]) => JSON.stringify(product[key as keyof Product]) !== JSON.stringify(value));
    if (changed) await updateRecord<Product>(db, 'products', productId, next);
  });
}

export type SupplierFields = Pick<Supplier, 'name' | 'contact' | 'kitchenId'>;

export async function createSupplier(db: GusDatabase, fields: SupplierFields): Promise<string> {
  const name = fields.name.trim();
  if (!name) throw new ProductError('A supplier needs a name.');
  return db.transaction(async (db) => {
    await checkLinks(db, { kitchenId: fields.kitchenId });
    return createRecord<Supplier>(db, 'suppliers', { name, contact: fields.contact.trim(), kitchenId: fields.kitchenId, cutOff: null, minimumOrder: null, deliveryDays: [], archivedAt: null });
  });
}

export async function updateSupplier(db: GusDatabase, supplierId: string, fields: Partial<SupplierFields>): Promise<void> {
  const next = { ...fields, ...(fields.name !== undefined ? { name: fields.name.trim() } : {}), ...(fields.contact !== undefined ? { contact: fields.contact.trim() } : {}) };
  if (next.name === '') throw new ProductError('A supplier needs a name.');
  await db.transaction(async (db) => {
    const supplier = await db.suppliers.get(supplierId);
    if (!supplier || supplier.deletedAt) throw new ProductError('That supplier no longer exists.');
    await checkLinks(db, { kitchenId: next.kitchenId });
    const changed = Object.entries(next).some(([key, value]) => JSON.stringify(supplier[key as keyof Supplier]) !== JSON.stringify(value));
    if (changed) await updateRecord<Supplier>(db, 'suppliers', supplierId, next);
  });
}
