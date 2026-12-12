// Lógica de "Calcular asado" sin UI (docs/calcularAsado-guia.md, rediseno-embutidos-asado.md y
// rediseno-filtro-cortes-asado.md). Port de js/components/catalog/calcularAsado.js y del filtro de app.js.
import { asadoPortion, sellable } from "./advisor";
import { getMode } from "./pricing";
import type { DraftLine } from "./orderParser";
import { changeQty, createTicket, getActiveTicketId, getTicket, getTicketEntries, kgOf, renameTicket, setActiveTicketId } from "./cartStore";
import type { Category, Product, Products } from "./types";

export const TICKET_NAME = "Ticket Asado";
/** Solo para traducir "personas sin cubrir" a kg en el contador. */
const KG_BASE_POR_PERSONA = 0.5;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Mueve "cerdo" justo antes de "pollo" (si ambas existen), sin tocar el resto del orden. */
export function reorderForAsado(order: string[]): string[] {
  const cerdo = order.indexOf("cerdo");
  const pollo = order.indexOf("pollo");
  if (cerdo === -1 || pollo === -1 || cerdo < pollo) return order;
  const next = order.filter((k) => k !== "cerdo");
  next.splice(next.indexOf("pollo"), 0, "cerdo");
  return next;
}

/** Chip "Cortes de asado": filtra y reordena según asadoOrder.json (solo las categorías que figuran ahí). */
export function applyAsadoOrder(category: Category, order: string[] | undefined): Category {
  if (!order) return category;
  const byName = new Map(category.items.map((i) => [i.name, i]));
  return { ...category, items: order.map((n) => byName.get(n)).filter((i): i is Product => !!i) };
}

/** Reusa el ticket activo si está vacío; si no, crea uno nuevo. Deja activo el "Ticket Asado". */
export function startAsadoTicket(): string {
  const current = getActiveTicketId();
  // Si ya está parado en un asado, sigue en ese: no se duplica.
  if (getTicket(current)?.name === TICKET_NAME) return current;
  if (getTicketEntries(current).length === 0) {
    renameTicket(current, TICKET_NAME);
    return current;
  }
  const id = createTicket(TICKET_NAME);
  setActiveTicketId(id);
  return id;
}

export interface Progress {
  kgFaltan: number;
  /** Para cuántas personas alcanza la carne anotada. */
  cubiertas: number;
  pct: number;
  provoletaQty: number;
  provoletaSugerida: number;
}

/**
 * Cuánto de lo agregado al Ticket Asado ya "cubre" a las personas. Cada línea cuenta según su propio
 * `indiceAsado`. La provoleta no cuenta como carne (se sugiere 1 cada 2 personas).
 */
export function computeProgress(ticketId: string, personas: number): Progress {
  if (!getTicket(ticketId)) return { kgFaltan: 0, cubiertas: 0, pct: 0, provoletaQty: 0, provoletaSugerida: 0 };
  let cubiertas = 0;
  let provoletaQty = 0;
  getTicketEntries(ticketId).forEach((e) => {
    const idx = e.product.indiceAsado;
    if (!idx) return;
    if (e.category === "provoleta") {
      provoletaQty += e.qty;
      return;
    }
    cubiertas += kgOf(e) / idx;
  });
  return {
    kgFaltan: Math.max(0, round2((personas - cubiertas) * KG_BASE_POR_PERSONA)),
    pct: personas > 0 ? Math.min(100, Math.round((cubiertas / personas) * 100)) : 0,
    provoletaQty,
    provoletaSugerida: Math.ceil(personas / 2),
    cubiertas: Math.floor(cubiertas + 1e-9),
  };
}

/** Con piezas enteras y mínimos de venta suele ir de más: se avisa a partir de un quinto de sobra. */
export const sobra = (cubiertas: number, personas: number) => cubiertas >= personas * 1.2;

export const MEAT_CATEGORIES = ["vacuno", "cerdo", "pollo"];
const MEAT = new Set(MEAT_CATEGORIES);

/**
 * Reparte la gente en partes iguales entre los cortes elegidos. Cada corte entra al menos con su mínimo de
 * venta, así que con muchos cortes puede alcanzar para más gente: `cubiertas` lo dice antes de agregar.
 */
export function planWithCuts(products: Products, names: string[], personas: number) {
  let cubiertas = 0;
  const lines = names.flatMap((name) => {
    const item = MEAT_CATEGORIES.flatMap((c) => products[c]?.items ?? []).find((i) => i.name === name);
    if (!item) return [];
    const porPersona = item.indiceAsado ?? asadoPortion(item.cut);
    const sale = sellable(products, name, (personas / names.length) * porPersona);
    if (!sale) return [];
    cubiertas += sale.kg / porPersona;
    return [sale.line];
  });
  const total = lines.reduce((s, l) => s + l.qty * getMode(l.item, l.mode)!.unitPrice, 0);
  const kg = lines.reduce((s, l) => s + (l.mode === "kilo" ? l.qty : l.qty * getMode(l.item, l.mode)!.pesoAproxKg!), 0);
  return { lines, total, kg, cubiertas: Math.floor(cubiertas + 1e-9) };
}

/**
 * Cuando sobra, qué cortes conviene sacar: solo los que, sin ellos, sigue alcanzando para todos y se paga
 * menos. Primero el que más ahorra.
 */
export function sacables(products: Products, names: string[], personas: number) {
  if (names.length < 2) return [];
  const { total } = planWithCuts(products, names, personas);
  return names
    .map((name) => {
      const sin = planWithCuts(products, names.filter((n) => n !== name), personas);
      return { name, ahorro: total - sin.total, cubiertas: sin.cubiertas };
    })
    .filter((o) => o.ahorro > 0 && o.cubiertas >= personas)
    .sort((a, b) => b.ahorro - a.ahorro)
    .slice(0, 3);
}

/** Reemplaza la carne del Ticket Asado por la propuesta; los acompañamientos quedan. */
export function fillMeat(ticketId: string, lines: DraftLine[]) {
  getTicketEntries(ticketId)
    .filter((e) => MEAT.has(e.category))
    .forEach((e) => changeQty(e.category, e.product, e.mode, -e.qty, e.preparacion, ticketId));
  lines.forEach((l) => changeQty(l.catKey, l.item, l.mode, l.qty, l.preparacion, ticketId));
}
