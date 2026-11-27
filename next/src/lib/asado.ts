// Lógica de "Calcular asado" sin UI (docs/calcularAsado-guia.md, rediseno-embutidos-asado.md y
// rediseno-filtro-cortes-asado.md). Port de js/components/catalog/calcularAsado.js y del filtro de app.js.
import { changeQty, createTicket, getActiveTicketId, getTicket, getTicketEntries, kgOf, renameTicket, setActiveTicketId } from "./cartStore";
import { DEFAULT_OPTION } from "./preparation";
import type { Category, ModeKey, Product, Products } from "./types";

export const TICKET_NAME = "Ticket Asado";
/** Solo para traducir "personas sin cubrir" a kg en el contador. */
const KG_BASE_POR_PERSONA = 0.5;
export const CHORIZO_DEFAULT_NAME = "Chorizo Puro Cerdo";
export const PROVOLETA_NAME = "Provoleta";
/** Achuras que se venden como pieza entera: seleccionarlas agrega 1 pieza, no una fracción en kg. */
const ACHURA_PIEZA_ENTERA = new Set(["Mondongo", "Hígado"]);

export type ExtraKey = "embutidos" | "provoleta" | "achuras";
/** Orden en que se pregunta al terminar, si falta alguna. */
export const CHECKLIST_FINAL: { key: ExtraKey; pregunta: string }[] = [
  { key: "embutidos", pregunta: "¿Querés agregar embutidos?" },
  { key: "provoleta", pregunta: "¿Querés agregar provoleta?" },
  { key: "achuras", pregunta: "¿Querés agregar achuras?" },
];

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
  pct: number;
  provoletaQty: number;
  provoletaSugerida: number;
}

/**
 * Cuánto de lo agregado al Ticket Asado ya "cubre" a las personas. Cada línea cuenta según su propio
 * `indiceAsado`. La provoleta no cuenta como carne (se sugiere 1 cada 2 personas).
 */
export function computeProgress(ticketId: string, personas: number): Progress {
  if (!getTicket(ticketId)) return { kgFaltan: 0, pct: 0, provoletaQty: 0, provoletaSugerida: 0 };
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
  };
}

/** Categorías de la cadena final que el ticket todavía no tiene. */
export function missingExtras(ticketId: string, products: Products) {
  const yaTiene = new Set(getTicket(ticketId) ? getTicketEntries(ticketId).map((e) => e.category) : []);
  return CHECKLIST_FINAL.filter((c) => products[c.key] && !yaTiene.has(c.key));
}

/** Cantidad en el Ticket Asado de un producto en un modo (siempre preparación default). */
export function ticketQty(ticketId: string, item: Product, mode: ModeKey): number {
  if (!getTicket(ticketId)) return 0;
  const entry = getTicketEntries(ticketId).find(
    (e) => e.product.name === item.name && e.mode === mode && e.preparacion === DEFAULT_OPTION
  );
  return entry ? entry.qty : 0;
}

const achuraMode = (item: Product): ModeKey => (ACHURA_PIEZA_ENTERA.has(item.name) ? "unidad" : "kilo");

/** Modo selección: ¿está elegido este producto en el Ticket Asado? */
export function isExtraSelected(kind: "embutidos" | "achuras", ticketId: string, item: Product): boolean {
  return ticketQty(ticketId, item, kind === "embutidos" ? "unidad" : achuraMode(item)) > 0;
}

/**
 * Seleccionar/sacar un embutido (1 unidad por persona) o una achura (`indiceAsado × personas` kg,
 * o 1 pieza si se vende entera). Opera sobre el Ticket Asado aunque haya otro ticket activo.
 */
export function toggleExtra(kind: "embutidos" | "achuras", ticketId: string, item: Product, personas: number) {
  const mode = kind === "embutidos" ? "unidad" : achuraMode(item);
  const current = ticketQty(ticketId, item, mode);
  let target: number;
  if (kind === "embutidos") target = personas;
  else if (mode === "unidad") target = 1;
  else target = round2((item.indiceAsado || 0) * personas);
  changeQty(kind, item, mode, current > 0 ? -current : target, DEFAULT_OPTION, ticketId);
}
