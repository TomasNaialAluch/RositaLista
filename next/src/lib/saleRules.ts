// Verifica un pedido contra los mínimos de data/products.json y arma la explicación para el cliente.
// Los importes salen siempre de acá (nunca de la IA).
import type { Choice, DraftLine, Question } from "./orderParser";
import { getMode, money } from "./pricing";
import type { ModeKey, Product } from "./types";

export function amountText(line: DraftLine): string {
  if (line.mode === "kilo") return `${line.qty} kg`;
  return `${line.qty} ${line.qty === 1 ? "unidad" : "unidades"}`;
}

/**
 * Si piden por kilo menos de lo que se puede vender (mínimo por kilo, o el peso de la pieza en los
 * cortes que solo van enteros), devuelve la explicación con las alternativas. Si se puede, null.
 */
export function belowMinimum(
  catKey: string,
  item: Product,
  requestedMode: ModeKey,
  qty: number,
  preparacion: string
): Question | null {
  if (requestedMode !== "kilo") return null;
  const kilo = getMode(item, "kilo");
  const unidad = getMode(item, "unidad");
  const minimum = kilo ? kilo.minQty : unidad?.pesoAproxKg;
  if (minimum === undefined || minimum === null || qty >= minimum) return null;

  const option = (mode: ModeKey, amount: number): Choice => {
    const info = getMode(item, mode)!;
    const line: DraftLine = { catKey, item, mode, qty: amount, preparacion };
    const label =
      mode === "kilo" ? amountText(line) : `${amount === 1 ? "Pieza entera" : `${amount} piezas`} (~${info.pesoAproxKg} kg)`;
    return { label: `${label} · ${money(amount * info.unitPrice)}`, line };
  };

  const text = [`No puedo anotarte ${qty} kg de ${item.name}.`];
  const choices: Choice[] = [];
  if (kilo) {
    text.push(`Por kilo, el mínimo es ${kilo.minQty} kg a ${money(kilo.precioPorKg)} / kg: ${money(kilo.minQty * kilo.unitPrice)}.`);
    choices.push(option("kilo", kilo.minQty));
  }
  if (unidad) {
    const piece = `pieza entera de ~${unidad.pesoAproxKg} kg a ${money(unidad.precioPorKg)} / kg: unos ${money(unidad.unitPrice)}.`;
    if (!kilo) text.push(`Se vende solo por ${piece}`);
    else {
      const diff = kilo.precioPorKg - unidad.precioPorKg;
      text.push(`También podés llevar la ${piece}`);
      if (diff > 0) text.push(`Así el kilo te sale ${money(diff)} menos.`);
      else if (diff < 0) text.push(`Así el kilo te sale ${money(-diff)} más.`);
      else text.push("El precio por kilo es el mismo.");
    }
    // Chorizos y similares: una sola unidad pesa gramos, el pedido útil se cuenta.
    choices.push(option("unidad", unidad.pesoAproxKg! < 0.5 ? Math.max(1, Math.round(qty / unidad.pesoAproxKg!)) : 1));
  }
  return { text: text.join("\n"), choices };
}
