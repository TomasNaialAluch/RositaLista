// El borrador que se arma en el chat. Recién pasa al carrito cuando el usuario confirma.
import { changeQty } from "./cartStore";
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

export function addDraftToCart(draft: DraftLine[]) {
  draft.forEach((l) => changeQty(l.catKey, l.item, l.mode, l.qty, l.preparacion));
}
