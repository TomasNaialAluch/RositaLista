// El pedido del chat es el mismo carrito de las tarjetas: lo que se anota acá entra directo, y lo que se
// toca en las tarjetas se ve en el chat.
import { changeQty, getActiveTicketId, getTicketEntries } from "./cartStore";
import { amountText, type DraftLine } from "./orderParser";
import { getMode, money } from "./pricing";
import { DEFAULT_OPTION } from "./preparation";

export const lineKey = (l: DraftLine) => `${l.catKey}|${l.item.name}|${l.mode}|${l.preparacion}`;

/** Suma líneas nuevas al borrador; si ya estaba la misma combinación, acumula la cantidad. */
export function mergeLines(draft: DraftLine[], added: DraftLine[]): DraftLine[] {
  const out = draft.map((l) => ({ ...l }));
  for (const line of added) {
    const existing = out.find((l) => lineKey(l) === lineKey(line));
    if (existing) existing.qty += line.qty;
    else out.push({ ...line });
  }
  return out;
}

export function describeLine(line: DraftLine) {
  const mode = getMode(line.item, line.mode)!;
  const prep = line.preparacion === DEFAULT_OPTION ? "" : ` · ${line.preparacion}`;
  const weight = line.mode === "unidad" ? ` (~${Math.round(mode.pesoAproxKg! * line.qty * 10) / 10} kg)` : "";
  return {
    title: `${line.item.name}${prep}`,
    detail: `${amountText(line)}${weight} · ${money(mode.precioPorKg)} / kg`,
    price: line.qty * mode.unitPrice,
    kg: line.mode === "kilo" ? line.qty : line.qty * mode.pesoAproxKg!,
  };
}

export function draftTotals(draft: DraftLine[]) {
  const parts = draft.map(describeLine);
  return {
    total: parts.reduce((s, p) => s + p.price, 0),
    kg: Math.round(parts.reduce((s, p) => s + p.kg, 0) * 10) / 10,
  };
}

/** Lo que hay en el pedido activo del carrito, con la forma que usa el chat. */
export function cartLines(): DraftLine[] {
  return getTicketEntries(getActiveTicketId())
    // Al repartir pedidos pueden quedar kilos de un corte que solo se vende por pieza: el chat no los toca.
    .filter((e) => getMode(e.product, e.mode))
    .map((e) => ({ catKey: e.category, item: e.product, mode: e.mode, qty: e.qty, preparacion: e.preparacion }));
}

/** Lo que `after` saca o achica respecto de `before`. */
export function removedLines(before: DraftLine[], after: DraftLine[]): DraftLine[] {
  return before.flatMap((l) => {
    const left = after.find((a) => lineKey(a) === lineKey(l))?.qty ?? 0;
    return left < l.qty ? { ...l, qty: l.qty - left } : [];
  });
}

/** De `lines`, lo que sigue estando en `current` (nunca más de lo que hay). */
export function stillThere(lines: DraftLine[], current: DraftLine[]): DraftLine[] {
  return lines.flatMap((l) => {
    const qty = Math.min(l.qty, current.find((c) => lineKey(c) === lineKey(l))?.qty ?? 0);
    return qty > 0 ? { ...l, qty } : [];
  });
}

/**
 * Lleva al carrito lo que cambió entre `before` y `after`. Se aplica solo la diferencia, así no se pisa
 * lo que se haya sumado desde las tarjetas mientras la IA contestaba.
 */
export function applyOrderChanges(before: DraftLine[], after: DraftLine[]) {
  const lines = new Map<string, { line: DraftLine; delta: number }>();
  const count = (line: DraftLine, delta: number) => {
    const key = lineKey(line);
    lines.set(key, { line, delta: (lines.get(key)?.delta ?? 0) + delta });
  };
  before.forEach((l) => count(l, -l.qty));
  after.forEach((l) => count(l, l.qty));
  lines.forEach(({ line: l, delta }) => {
    if (delta) changeQty(l.catKey, l.item, l.mode, delta, l.preparacion);
  });
}
