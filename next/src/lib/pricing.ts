// Lógica de precios: a partir de `item.venta` calcula los modos de compra
// disponibles (por kilo y/o por unidad). Port 1:1 de js/pricing.js.
import type { ModeKey, Product, SaleMode } from "./types";

export const money = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

export function getSaleModes(item: Product): SaleMode[] {
  const venta = item.venta || {};
  const modes: SaleMode[] = [];

  if (venta.kilo) {
    const minQty = venta.kilo.minKg || 1;
    modes.push({
      key: "kilo",
      label: "Por Kilo",
      aliasName: null,
      unitPrice: venta.kilo.precioPorKg,
      unitLabel: "kg",
      minQty,
      precioPorKg: venta.kilo.precioPorKg,
      pesoAproxKg: null,
      detail:
        minQty > 1
          ? `${money(venta.kilo.precioPorKg)} / kg (mín. ${minQty} kg)`
          : `${money(venta.kilo.precioPorKg)} / kg`,
    });
  }

  if (venta.unidad) {
    const unitPrice = venta.unidad.precioPorKg * venta.unidad.pesoAproxKg;
    modes.push({
      key: "unidad",
      label: "Por Unidad",
      aliasName: venta.unidad.nombre || null,
      unitPrice,
      unitLabel: "unidad",
      minQty: 1,
      precioPorKg: venta.unidad.precioPorKg,
      pesoAproxKg: venta.unidad.pesoAproxKg,
      detail: `${money(venta.unidad.precioPorKg)} / kg (~${venta.unidad.pesoAproxKg} kg) = ${money(unitPrice)}`,
    });
  }

  return modes;
}

/**
 * El precio partido en dos para el catálogo en mobile: el valor por kilo como titular y, abajo,
 * lo que se paga de verdad (la pieza o el mínimo). Evita "$ 21.000 / kg (~2 kg) = $ 42.000" en una línea.
 */
export function priceParts(mode: SaleMode): { headline: string; note: string | null } {
  const headline = `${money(mode.precioPorKg)} / kg`;
  if (mode.key === "unidad") return { headline, note: `Pieza ~${mode.pesoAproxKg} kg: ${money(mode.unitPrice)}` };
  return { headline, note: mode.minQty > 1 ? `Mínimo ${mode.minQty} kg` : null };
}

export function getMode(item: Product, modeKey: ModeKey): SaleMode | null {
  return getSaleModes(item).find((m) => m.key === modeKey) || null;
}
