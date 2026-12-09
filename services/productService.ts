import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
} from "firebase/firestore";

import { db } from "../firebase/firebase";

export const DEFAULT_HIDDEN_CATEGORY_IDS = [
  "APPLIANCES", "BOOKS", "MOBILES", "FURNITURE", "ELECTRONICS", "KIDS_FASHION",
] as const;

export async function getHiddenCategoryIds(): Promise<string[]> {
  try {
    const snapshot = await getDoc(doc(db, "settings", "categoryVisibility"));
    if (!snapshot.exists()) return [...DEFAULT_HIDDEN_CATEGORY_IDS];
    const ids = snapshot.data().hiddenCategoryIds;
    if (!Array.isArray(ids) || !ids.every((id: unknown) => typeof id === "string")) {
      return [...DEFAULT_HIDDEN_CATEGORY_IDS];
    }
    return [...new Set(ids)];
  } catch (error) {
    console.log("Category visibility loading error:", error);
    return [...DEFAULT_HIDDEN_CATEGORY_IDS];
  }
}

function isHiddenCategory(product: any, hiddenIds: string[]) {
  const rawCategoryId = String(product.categoryId || "").trim();
  const rawCategory = String(product.category || "").trim();
  const candidate = (rawCategoryId || rawCategory).toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

  // Current nested category IDs retain their root category as a prefix.
  if (hiddenIds.some((id) => candidate === id || candidate.startsWith(`${id}_`))) {
    return true;
  }

  // Older product records may have only a display-name category field.
  const legacyNames: Record<string, string> = {
    APPLIANCES: "APPLIANCES",
    BOOKS: "BOOKS",
    MOBILES: "MOBILES",
    FURNITURE: "FURNITURE",
    ELECTRONICS: "ELECTRONICS",
    "KIDS FASHION": "KIDS_FASHION",
  };
  const legacyId = legacyNames[rawCategory.toUpperCase()];
  return Boolean(legacyId && hiddenIds.includes(legacyId));
}

/*
  Real Firestore product documents (created by the web seller flow)
  use a different field set than this app's screens expect — title
  not name, sellingPrice not price, thumbnail/images[] not image,
  discount not discountPercent, categoryId not category, and a
  differently-shaped variants array. This is the single place that
  reconciles the two, so every screen can keep using its existing
  field names unchanged.
*/
function normalizeProduct(id: string, data: any) {

  const rawVariants = data.variants;

  /*
    Web's real variant shape ({id,attributes,stock,price}) is
    structurally different from what the variant selector UI expects
    ({label,options[]}). Passing the raw shape through would crash
    that UI (options.map on undefined), so only pass variants through
    when they already match the shape it understands.
  */
  const hasCompatibleVariantShape =
    Array.isArray(rawVariants) &&
    rawVariants.every(
      (variant: any) =>
        variant &&
        typeof variant.label === "string" &&
        Array.isArray(variant.options)
    );

  return {
    id,
    ...data,
    name: data.name || data.title || "",
    price: data.price ?? data.sellingPrice ?? 0,
    image:
      data.image ||
      data.thumbnail ||
      data.images?.[0] ||
      "",
    images: Array.isArray(data.images) ? data.images : [],
    mrp: data.mrp ?? 0,
    discountPercent: data.discountPercent ?? data.discount ?? 0,
    gstPercent: data.gstPercent || 0,
    vendorId: data.vendorId || "",
    vendorName: data.vendorName || "",
    stock: data.stock,
    category: data.category || data.categoryId || "",
    // Keep the legacy category field available as a fallback when old
    // documents do not have categoryId.
    categoryId: data.categoryId || data.category || "",
    variants: hasCompatibleVariantShape ? rawVariants : [],
  };

}

export async function getProducts() {
  try {

    const q = query(
      collection(db, "products"),
      orderBy("createdAt", "desc")
    );

    const snapshot = await getDocs(q);

    const products = snapshot.docs.map((doc) =>
      normalizeProduct(doc.id, doc.data())
    );
    const hiddenIds = await getHiddenCategoryIds();
    return products.filter((product) => !isHiddenCategory(product, hiddenIds));

  } catch (error) {

    console.log("Product Loading Error:", error);

    return [];

  }
}

export async function getProductById(id: string) {
  try {

    const snapshot = await getDoc(
      doc(db, "products", id)
    );

    if (!snapshot.exists()) {
      return null;
    }

    const product = normalizeProduct(snapshot.id, snapshot.data());
    const hiddenIds = await getHiddenCategoryIds();
    return isHiddenCategory(product, hiddenIds) ? null : product;

  } catch (error) {

    console.log("Product Loading Error:", error);

    return null;

  }
}

export async function getProductsByCategory(category: string) {
  try {

    const products = await getProducts();
    const requested = category.trim().toLowerCase();
    const requestedId = category.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    return products.filter((product: any) =>
      String(product.category || "").trim().toLowerCase() === requested ||
      String(product.categoryId || "").trim().toUpperCase() === requestedId
    );

  } catch (error) {

    console.log("Product Loading Error:", error);

    return [];

  }
}