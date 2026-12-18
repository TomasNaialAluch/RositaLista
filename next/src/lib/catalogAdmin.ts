// Lógica pura del panel admin: validación y armado de cortes, sin tocar Firebase ni React.
import type { Config, Product, Products } from "./types";

export const BLANK_ITEM: Product = {
  name: "",
  cut: "",
  min: "",
  venta: {},
  opcionesPreparacion: [],
  indiceAsado: 0.5,
};

/** Clave interna de categoría a partir del nombre: "Cordero Patagónico" → "cordero-patagonico". */
export function slugCategoryKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Errores que impiden guardar el catálogo (cada uno dice dónde está el problema). Vacío = todo bien. */
export function validateCatalog(categories: Products): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const category of Object.values(categories)) {
    for (const item of category.items) {
      const label = `${category.label} · ${item.name.trim() || "(sin nombre)"}`;
      if (!item.name.trim()) {
        errors.push(`${category.label}: hay un corte sin nombre.`);
        continue;
      }
      const dup = item.name.trim().toLowerCase();
      if (seen.has(dup)) errors.push(`${label}: el nombre está repetido.`);
      seen.add(dup);
      const { kilo, unidad } = item.venta;
      if (!kilo && !unidad) errors.push(`${label}: necesita precio por kilo o por unidad.`);
      if (kilo && !(kilo.precioPorKg > 0)) errors.push(`${label}: el precio por kilo tiene que ser mayor a 0.`);
      if (unidad && !(unidad.precioPorKg > 0)) errors.push(`${label}: el precio de la pieza tiene que ser mayor a 0.`);
      if (unidad && !(unidad.pesoAproxKg > 0)) errors.push(`${label}: el peso de la pieza tiene que ser mayor a 0.`);
    }
  }
  return errors;
}

export function validateConfig(config: Config): string[] {
  const errors: string[] = [];
  if (!/^\d{10,15}$/.test(config.whatsappNumber)) {
    errors.push("El WhatsApp va solo con números y código de país (ej: 5491166246009).");
  }
  if (!(config.ventaMinimaKg >= 0)) errors.push("El mínimo de venta no puede ser negativo.");
  const names = new Set<string>();
  for (const b of config.barrios) {
    if (!b.nombre.trim()) errors.push("Hay un barrio sin nombre.");
    else if (names.has(b.nombre.trim().toLowerCase())) errors.push(`Barrio repetido: ${b.nombre}.`);
    names.add(b.nombre.trim().toLowerCase());
    if (!(b.costoEnvio >= 0)) errors.push(`${b.nombre || "Barrio"}: el costo de envío no puede ser negativo.`);
  }
  return errors;
}

/** Mueve un elemento una posición arriba (-1) o abajo (+1). Devuelve una copia. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = list.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Saca los campos vacíos antes de guardar, para no ensuciar el catálogo. */
export function cleanItem(item: Product): Product {
  const out: Product = { ...item, name: item.name.trim() };
  if (!out.cut?.trim()) delete out.cut;
  if (!out.min?.trim()) delete out.min;
  if (!out.opcionesPreparacion?.length) delete out.opcionesPreparacion;
  if (out.indiceAsado === undefined || Number.isNaN(out.indiceAsado)) delete out.indiceAsado;
  return out;
}

export function cleanCatalog(categories: Products): Products {
  const out: Products = {};
  for (const [key, cat] of Object.entries(categories)) {
    out[key] = { label: cat.label.trim(), items: cat.items.map(cleanItem) };
  }
  // Firestore rechaza valores `undefined`: el viaje por JSON los descarta.
  return JSON.parse(JSON.stringify(out)) as Products;
}

// ---- Ajuste masivo de precios -------------------------------------------------------------------

export type PriceTarget = "kilo" | "unidad" | "ambos";

export interface BulkSpec {
  /** "pesos": suma o resta una cantidad fija por kg. "porcentaje": sube o baja un % del precio actual. */
  unit: "pesos" | "porcentaje";
  /** Positivo sube, negativo baja. */
  amount: number;
  target: PriceTarget;
  /** Se redondea al múltiplo más cercano (0 = sin redondeo). */
  roundTo: number;
}

export interface BulkChange {
  category: string;
  index: number;
  name: string;
  field: "kilo" | "unidad";
  before: number;
  after: number;
}

/** Precio nuevo según el ajuste, redondeado. No valida que sea mayor a 0: eso lo hace `previewBulk`. */
export function adjustPrice(price: number, spec: Pick<BulkSpec, "unit" | "amount" | "roundTo">): number {
  const raw = spec.unit === "porcentaje" ? price * (1 + spec.amount / 100) : price + spec.amount;
  return spec.roundTo > 0 ? Math.round(raw / spec.roundTo) * spec.roundTo : Math.round(raw);
}

/** Cortes elegidos con su clave `categoria:posicion`. Devuelve cada precio que cambiaría. */
export function previewBulk(categories: Products, selected: Iterable<string>, spec: BulkSpec): BulkChange[] {
  const out: BulkChange[] = [];
  for (const id of selected) {
    const sep = id.lastIndexOf(":");
    const category = id.slice(0, sep);
    const index = Number(id.slice(sep + 1));
    const item = categories[category]?.items[index];
    if (!item) continue;
    for (const field of ["kilo", "unidad"] as const) {
      if (spec.target !== "ambos" && spec.target !== field) continue;
      const venta = item.venta[field];
      if (!venta) continue;
      const after = adjustPrice(venta.precioPorKg, spec);
      if (after !== venta.precioPorKg) out.push({ category, index, name: item.name, field, before: venta.precioPorKg, after });
    }
  }
  return out;
}

/** Cambios que dejarían un precio en 0 o negativo: no se pueden aplicar. */
export function invalidBulk(changes: BulkChange[]): BulkChange[] {
  return changes.filter((c) => !(c.after > 0));
}

/** Aplica los cambios sobre una copia del catálogo. */
export function applyBulk(categories: Products, changes: BulkChange[]): Products {
  const next = structuredClone(categories);
  for (const c of changes) {
    const venta = next[c.category]?.items[c.index]?.venta[c.field];
    if (venta) venta.precioPorKg = c.after;
  }
  return next;
}
