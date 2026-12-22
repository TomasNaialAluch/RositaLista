// Estado y matemática del pedido (tickets, líneas, kilos, envío). Port de
// js/components/cart/cartState.js: misma lógica, pero ahora cada mutación
// avisa a los suscriptores (useCart) para que React vuelva a pintar.
import { useSyncExternalStore } from "react";
import { getMode, getSaleModes } from "./pricing";
import { DEFAULT_OPTION, hasChoice } from "./preparation";
import type { Config, ModeKey, Product, Products } from "./types";

export const OTRO_BARRIO = "__OTRO__";
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineEntry {
  qty: number;
  unitPrice: number;
  unitLabel: "kg" | "unidad";
  modeLabel: string;
  preparacion: string;
  product: Product;
  category: string;
  mode: ModeKey;
}
export type KeyedEntry = LineEntry & { key: string };
interface Ticket {
  name: string;
  lines: Record<string, LineEntry>;
}

const tickets: Record<string, Ticket> = {};
const ticketOrder: string[] = [];
let activeTicketId = "";
let ticketIdCounter = 0;
let CONFIG: Config = { whatsappNumber: "", ventaMinimaKg: 0, barrios: [] } as unknown as Config;
const shipping: { choice: string | null; otro: string } = { choice: null, otro: "" };

// ---- Suscripción (reemplaza al "Cart.updateUI()" manual del estático) ----
let version = 0;
const listeners = new Set<() => void>();
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** Hace que el componente se vuelva a pintar cada vez que cambia el pedido. */
export function useCart(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0
  );
}

// ---- Tickets ----
export function createTicket(name?: string): string {
  ticketIdCounter += 1;
  const id = `t${ticketIdCounter}`;
  tickets[id] = { name: name || `Pedido ${ticketOrder.length + 1}`, lines: {} };
  ticketOrder.push(id);
  emit();
  return id;
}

export function renameTicket(ticketId: string, name: string) {
  if (tickets[ticketId]) {
    tickets[ticketId].name = name;
    emit();
  }
}

/** Borra un ticket; lo que tenía se fusiona (en kilos) con el anterior. No se puede borrar el único. */
export function deleteTicket(ticketId: string): boolean {
  if (ticketOrder.length <= 1) return false;
  const idx = ticketOrder.indexOf(ticketId);
  if (idx === -1) return false;
  const targetId = ticketOrder[idx === 0 ? 1 : idx - 1];

  getTicketEntries(ticketId).forEach((entry) => {
    mergeKgIntoTicket(targetId, entry.product, entry.category, entry.preparacion, kgOf(entry), precioPorKgOf(entry));
  });

  delete tickets[ticketId];
  ticketOrder.splice(idx, 1);
  if (activeTicketId === ticketId) activeTicketId = targetId;
  emit();
  return true;
}

// ---- Cantidades y kilos ----
export function kgOf(entry: LineEntry): number {
  if (entry.unitLabel === "kg") return entry.qty;
  const modeData = entry.product.venta[entry.mode];
  return entry.qty * (modeData && "pesoAproxKg" in modeData ? modeData.pesoAproxKg : 1);
}

export function precioPorKgOf(entry: LineEntry): number {
  return entry.unitLabel === "kg" ? entry.unitPrice : entry.product.venta[entry.mode]!.precioPorKg;
}

function mergeKgIntoTicket(
  targetTicketId: string,
  product: Product,
  category: string,
  preparacion: string,
  kg: number,
  precioPorKg: number
) {
  const key = `${category}|${product.name}|kilo|${preparacion}`;
  const lines = tickets[targetTicketId].lines;
  const existingKg = lines[key] ? lines[key].qty : 0;
  lines[key] = {
    qty: round2(existingKg + kg),
    unitPrice: precioPorKg,
    unitLabel: "kg",
    modeLabel: "Por Kilo",
    preparacion,
    product,
    category,
    mode: "kilo",
  };
}

export function applySplit(
  sourceTicketId: string,
  lineKey: string,
  allocations: { targetId: string; kg: number }[],
  newTicket?: { name: string; kg: number } | null
) {
  const entry = tickets[sourceTicketId].lines[lineKey];
  if (!entry) return;
  const precio = precioPorKgOf(entry);
  delete tickets[sourceTicketId].lines[lineKey];

  allocations.forEach(({ targetId, kg }) => {
    if (kg > 0) mergeKgIntoTicket(targetId, entry.product, entry.category, entry.preparacion, kg, precio);
  });
  if (newTicket && newTicket.kg > 0) {
    const newId = createTicket(newTicket.name);
    mergeKgIntoTicket(newId, entry.product, entry.category, entry.preparacion, newTicket.kg, precio);
  }
  emit();
}

/** Suma/resta sobre el ticket activo, salvo que se indique otro (ej: Calcular Asado opera sobre el Ticket Asado). */
export function changeQty(
  catKey: string,
  item: Product,
  mode: ModeKey,
  delta: number,
  preparacion?: string,
  ticketId: string = activeTicketId
): number {
  const modeInfo = getMode(item, mode);
  if (!modeInfo || !tickets[ticketId]) return 0;

  const prep = preparacion || DEFAULT_OPTION;
  const key = `${catKey}|${item.name}|${mode}|${prep}`;
  const lines = tickets[ticketId].lines;
  const current = lines[key]?.qty || 0;
  const next = Math.max(0, current + delta);

  if (next <= 0) {
    delete lines[key];
  } else {
    lines[key] = {
      qty: next,
      unitPrice: modeInfo.unitPrice,
      unitLabel: modeInfo.unitLabel,
      modeLabel: modeInfo.aliasName || modeInfo.label,
      preparacion: prep,
      product: item,
      category: catKey,
      mode,
    };
  }
  emit();
  return next;
}

export function getLineQty(catKey: string, item: Product, mode: ModeKey, preparacion?: string): number {
  const prep = preparacion || DEFAULT_OPTION;
  return tickets[activeTicketId]?.lines[`${catKey}|${item.name}|${mode}|${prep}`]?.qty || 0;
}

// ---- Lectura / totales ----
export function getTicketEntries(ticketId: string): KeyedEntry[] {
  return Object.entries(tickets[ticketId].lines)
    .map(([key, entry]) => ({ key, ...entry }))
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
}
export const getTicketTotal = (id: string) => getTicketEntries(id).reduce((s, e) => s + e.qty * e.unitPrice, 0);
export const getAllEntries = () => ticketOrder.flatMap((id) => getTicketEntries(id));
export const getTotalKg = () => getAllEntries().reduce((s, e) => s + kgOf(e), 0);
export const getGrandSubtotal = () => ticketOrder.reduce((s, id) => s + getTicketTotal(id), 0);
export const isBelowMinimum = () => getAllEntries().length > 0 && getTotalKg() < CONFIG.ventaMinimaKg;

/**
 * Envío: cuadrático en el avance hacia el mínimo (ver comentario original en
 * js/components/cart/cartState.js). 0 si llega al mínimo o es "Otro".
 */
export function getShippingCost(): number {
  if (!isBelowMinimum()) return 0;
  if (!shipping.choice || shipping.choice === OTRO_BARRIO) return 0;
  const barrio = (CONFIG.barrios || []).find((b) => b.nombre === shipping.choice);
  if (!barrio) return 0;
  const avance = getTotalKg() / CONFIG.ventaMinimaKg;
  const factor = Math.max(0, 1 - Math.pow(avance, 2));
  return Math.round((barrio.costoEnvio * factor) / 100) * 100;
}
export const getGrandTotal = () => getGrandSubtotal() + getShippingCost();

export function qtyLabel(entry: LineEntry): string {
  if (entry.unitLabel === "kg") return `${entry.qty} kg`;
  return `${entry.qty} ${entry.qty === 1 ? "unidad" : "unidades"}`;
}

export function lineName(entry: LineEntry): string {
  const tags: string[] = [];
  const modes = getSaleModes(entry.product);
  const showMode = modes.length > 1 || (entry.product.venta?.unidad && entry.mode === "kilo");
  if (showMode) tags.push(entry.modeLabel);
  if (hasChoice(entry.product)) tags.push(entry.preparacion);
  return tags.length ? `${entry.product.name} (${tags.join(", ")})` : entry.product.name;
}

// ---- Acceso a estado ----
let initialized = false;
export function initCart(config: Config) {
  CONFIG = config;
  if (!initialized) {
    initialized = true;
    activeTicketId = createTicket();
  }
}
export const getConfig = () => CONFIG;
export const getActiveTicketId = () => activeTicketId;
export const setActiveTicketId = (id: string) => {
  activeTicketId = id;
  emit();
};
export const getTicketOrder = () => ticketOrder.slice();
export const getTicket = (id: string) => tickets[id];
export const getShipping = () => ({ ...shipping });
export const setShippingChoice = (c: string | null) => {
  shipping.choice = c || null;
  emit();
};
export const setShippingOtro = (t: string) => {
  shipping.otro = t;
  emit();
};

/**
 * Pone al día los precios del pedido con el catálogo actual. Cada línea guarda el precio con el que
 * se sumó: sin esto, un pedido abierto (o restaurado del navegador) sigue con importes viejos aunque
 * el panel admin ya haya cambiado la lista. Si un producto ya no está, la línea queda como estaba.
 */
export function repriceCart(products: Products) {
  let changed = false;
  ticketOrder.forEach((id) => {
    Object.values(tickets[id].lines).forEach((line) => {
      const fresh = products[line.category]?.items.find((i) => i.name === line.product.name);
      if (!fresh) return;
      let unitPrice: number | undefined;
      if (line.unitLabel === "unidad") {
        unitPrice = getMode(fresh, line.mode)?.unitPrice;
      } else {
        // Por kilo, o una pieza repartida entre tickets (queda en kg): se busca de qué precio venía.
        const was = line.product.venta;
        if (was?.kilo && was.kilo.precioPorKg === line.unitPrice) unitPrice = fresh.venta?.kilo?.precioPorKg;
        else if (was?.unidad && was.unidad.precioPorKg === line.unitPrice) unitPrice = fresh.venta?.unidad?.precioPorKg;
        else unitPrice = getMode(fresh, line.mode)?.precioPorKg;
      }
      if (unitPrice !== undefined && unitPrice !== line.unitPrice) {
        line.unitPrice = unitPrice;
        changed = true;
      }
      line.product = fresh;
    });
  });
  if (changed) emit();
}

// ---- Guardado / restauración (ver lib/persist.ts) ----
export const subscribeCart = subscribe;

export type SavedLine = Omit<LineEntry, "product"> & { productName: string };
export interface SavedCart {
  tickets: { id: string; name: string; lines: Record<string, SavedLine> }[];
  activeTicketId: string;
  counter: number;
  shipping: { choice: string | null; otro: string };
}

export function exportState(): SavedCart {
  return {
    tickets: ticketOrder.map((id) => ({
      id,
      name: tickets[id].name,
      lines: Object.fromEntries(
        Object.entries(tickets[id].lines).map(([key, { product, ...rest }]) => [key, { ...rest, productName: product.name }])
      ),
    })),
    activeTicketId,
    counter: ticketIdCounter,
    shipping: { ...shipping },
  };
}

/** Reemplaza el pedido actual por el guardado. Devuelve false (sin tocar nada) si no es válido. */
export function importState(saved: SavedCart, products: Products): boolean {
  if (!Array.isArray(saved?.tickets) || saved.tickets.length === 0) return false;

  const restored = saved.tickets.map((t) => {
    const lines: Record<string, LineEntry> = {};
    Object.entries(t.lines || {}).forEach(([key, { productName, ...line }]) => {
      const product = products[line.category]?.items.find((i) => i.name === productName);
      if (product && line.qty > 0) lines[key] = { ...line, product };
    });
    return { id: t.id, name: t.name, lines };
  });

  ticketOrder.splice(0).forEach((id) => delete tickets[id]);
  restored.forEach(({ id, name, lines }) => {
    tickets[id] = { name, lines };
    ticketOrder.push(id);
  });
  activeTicketId = tickets[saved.activeTicketId] ? saved.activeTicketId : ticketOrder[0];
  ticketIdCounter = Math.max(saved.counter || 0, ticketOrder.length);
  shipping.choice = saved.shipping?.choice ?? null;
  shipping.otro = saved.shipping?.otro ?? "";
  repriceCart(products);
  emit();
  return true;
}
