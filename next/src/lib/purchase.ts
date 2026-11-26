// Reglas de compra de un producto (suma, resta, mínimo, combinaciones modo+preparación).
// Port de los helpers de js/components/catalog/cards.js, ahora sobre el store del carrito
// (la cantidad vive solo en el carrito: ya no hay un `state` paralelo en cada card).
import { changeQty, getLineQty } from "./cartStore";
import { getOptions } from "./preparation";
import type { ModeKey, Product, SaleMode } from "./types";

export interface Combo {
  modeKey: ModeKey;
  preparacion: string;
  qty: number;
}

/** "3 kg" o "2 unidades" según el modo. */
export function qtyText(mode: SaleMode, qty: number): string {
  return mode.unitLabel === "kg" ? `${qty} kg` : `${qty} ${qty === 1 ? "unidad" : "unidades"}`;
}

/**
 * Agrega 1 a una combinación (modo, preparación): si ya existía suma de a 1; si es nueva,
 * salta directo al mínimo de compra del modo (ej: Pechito de Cerdo por kilo arranca en 3 kg).
 */
export function addOrIncrement(catKey: string, item: Product, mode: SaleMode, prep: string): number {
  const existing = getLineQty(catKey, item, mode.key, prep);
  return changeQty(catKey, item, mode.key, existing > 0 ? 1 : mode.minQty, prep);
}

/** Suma de a 1 (el + del stepper). */
export function increment(catKey: string, item: Product, mode: SaleMode, prep: string): number {
  return changeQty(catKey, item, mode.key, 1, prep);
}

/**
 * Resta 1, salvo que ya esté en el mínimo de compra: ahí baja directo a 0 (saca la línea)
 * en vez de dejarla en una cantidad inválida por debajo del mínimo.
 */
export function decrementRespectingMin(catKey: string, item: Product, mode: SaleMode, prep: string): number {
  const current = getLineQty(catKey, item, mode.key, prep);
  return changeQty(catKey, item, mode.key, current > mode.minQty ? -1 : -current, prep);
}

/** Todas las combinaciones (modo, preparación) con cantidad > 0 en el ticket activo. */
export function activeCombos(catKey: string, item: Product, modes: SaleMode[]): Combo[] {
  const combos: Combo[] = [];
  for (const mode of modes) {
    for (const preparacion of getOptions(item)) {
      const qty = getLineQty(catKey, item, mode.key, preparacion);
      if (qty > 0) combos.push({ modeKey: mode.key, preparacion, qty });
    }
  }
  return combos;
}

/** Subtotal de todas las combinaciones activas de un producto. */
export function comboTotal(combos: Combo[], modes: SaleMode[]): number {
  return combos.reduce((sum, c) => sum + c.qty * (modes.find((m) => m.key === c.modeKey)?.unitPrice ?? 0), 0);
}
