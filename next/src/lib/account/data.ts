// Lo que se guarda de cada cuenta: favoritos, recetas y pedidos. Funciones puras, sin red.
import type { LineEntry } from "../cartStore";
import { getMode } from "../pricing";
import { getOptions, DEFAULT_OPTION } from "../preparation";
import type { ModeKey, Product, Products } from "../types";

export const MAX_ORDERS = 20;
export const MAX_RECIPES = 50;
const REPEAT_WINDOW_MS = 10 * 60 * 1000;

export interface SavedItem {
  catKey: string;
  name: string;
  mode: ModeKey;
  qty: number;
  preparacion: string;
}
export interface SavedOrder {
  id: string;
  date: number;
  items: SavedItem[];
  total: number;
}
export interface SavedRecipe {
  id: string;
  title: string;
  text: string;
  items: SavedItem[];
}
export interface UserData {
  favorites: string[];
  recipes: SavedRecipe[];
  orders: SavedOrder[];
}

export const emptyData = (): UserData => ({ favorites: [], recipes: [], orders: [] });

/** Lo que vuelve del almacenamiento no se da por bueno: lo que falte o venga roto queda vacío. */
export function readData(raw: unknown): UserData {
  const d = (raw ?? {}) as Partial<UserData>;
  const list = <T>(v: unknown, ok: (x: T) => boolean): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => !!x && ok(x)) : []);
  return {
    favorites: list<string>(d.favorites, (f) => typeof f === "string"),
    recipes: list<SavedRecipe>(d.recipes, (r) => typeof r.title === "string" && Array.isArray(r.items)),
    orders: list<SavedOrder>(d.orders, (o) => typeof o.date === "number" && Array.isArray(o.items)),
  };
}

export const favoriteKey = (catKey: string, name: string) => `${catKey}|${name}`;

export function toggleFavorite(data: UserData, key: string): UserData {
  const has = data.favorites.includes(key);
  return { ...data, favorites: has ? data.favorites.filter((f) => f !== key) : [...data.favorites, key] };
}

export const toSavedItem = (e: Pick<LineEntry, "category" | "product" | "mode" | "qty" | "preparacion">): SavedItem => ({
  catKey: e.category,
  name: e.product.name,
  mode: e.mode,
  qty: e.qty,
  preparacion: e.preparacion,
});

const sameItems = (a: SavedItem[], b: SavedItem[]) => JSON.stringify(a) === JSON.stringify(b);

/** El más nuevo primero. Tocar "Enviar" dos veces seguidas no duplica el pedido. */
export function addOrder(data: UserData, items: SavedItem[], total: number, now: number): UserData {
  if (!items.length) return data;
  const last = data.orders[0];
  if (last && now - last.date < REPEAT_WINDOW_MS && sameItems(last.items, items)) return data;
  return { ...data, orders: [{ id: String(now), date: now, items, total }, ...data.orders].slice(0, MAX_ORDERS) };
}

export function addRecipe(data: UserData, recipe: SavedRecipe): UserData {
  const others = data.recipes.filter((r) => r.id !== recipe.id);
  return { ...data, recipes: [recipe, ...others].slice(0, MAX_RECIPES) };
}

export const removeRecipe = (data: UserData, id: string): UserData => ({
  ...data,
  recipes: data.recipes.filter((r) => r.id !== id),
});

export interface Restored {
  catKey: string;
  item: Product;
  mode: ModeKey;
  qty: number;
  preparacion: string;
}

/**
 * Convierte lo guardado en líneas con los productos y precios de HOY. Lo que ya no se vende así se
 * informa en `missing`; una preparación que ya no existe vuelve a la de siempre.
 */
export function restoreItems(items: SavedItem[], products: Products): { lines: Restored[]; missing: string[] } {
  const lines: Restored[] = [];
  const missing: string[] = [];
  for (const saved of items) {
    const item = products[saved.catKey]?.items.find((i) => i.name === saved.name);
    if (!item || !getMode(item, saved.mode) || !(saved.qty > 0)) {
      missing.push(saved.name);
      continue;
    }
    const preparacion = getOptions(item).includes(saved.preparacion) ? saved.preparacion : DEFAULT_OPTION;
    lines.push({ catKey: saved.catKey, item, mode: saved.mode, qty: saved.qty, preparacion });
  }
  return { lines, missing };
}
