// Cambiar o sacar cosas del pedido escribiendo ("el vacío que sean 4", "sacame el peceto"): lo resuelven
// reglas fijas, sin IA. Así funciona también con la IA en su tope o caída, y sin riesgo de que se la
// interprete como una suma nueva.
import { DEFAULT_OPTION } from "./preparation";
import { amountText, parseOrder, type DraftLine, type Question } from "./orderParser";
import { belowMinimum } from "./saleRules";
import type { Products } from "./types";

/** Verbos de sacar, en cualquier parte de la frase (texto ya normalizado, sin tildes). */
export const REMOVE_ANYWHERE = /\b(?:sac|saqu|quit|borr|elimin|anul|cancel)\w*/;
/** Verbos de cambiar una cantidad ya anotada. */
export const MODIFY = /\b(?:cambi\w*|modific\w*|corrig\w*|actualiz\w*|reemplaz\w*|mejor|al final|que sea\w*|que queden?|pasalo|pasala|dejalo|dejala)\b/;
/** "Cambiame el vacío por peceto": es otro producto, no una cantidad; lo resuelve la IA. */
const SWAP = /\b(?:por|en vez de|en lugar de)\b/;

/**
 * Saca del pedido lo que el cliente nombra. Con una cantidad menor a la anotada ("sacame 1 kilo de
 * vacío") solo descuenta esa cantidad; si no, saca el corte entero. null = no nombró ningún corte.
 */
export function removeFromOrder(text: string, products: Products, draft: DraftLine[]): { next: DraftLine[]; changed: boolean } | null {
  const target = parseOrder(text, products, draft);
  const wanted = new Map<string, DraftLine | null>();
  target.questions.flatMap((q) => q.choices).forEach((c) => wanted.set(c.line.item.name, null));
  target.lines.forEach((l) => wanted.set(l.item.name, l));
  if (!wanted.size) return null;
  let next = draft;
  for (const [name, line] of wanted) {
    const same = line && next.find((l) => l.item.name === name && l.mode === line.mode);
    if (same && line.qty < same.qty) next = next.map((l) => (l === same ? { ...l, qty: l.qty - line.qty } : l));
    else next = next.filter((l) => l.item.name !== name);
  }
  return { next, changed: next.length !== draft.length || next.some((l, i) => l.qty !== draft[i].qty) };
}

export interface Replacement {
  next: DraftLine[];
  /** Cambios que no se pudieron aplicar solos (por ejemplo, bajo el mínimo de venta). */
  questions: Question[];
  changed: DraftLine[];
}

/**
 * "Cambiame el vacío a 4 kilos": la cantidad nueva reemplaza a la anotada, no se suma. Solo actúa si todo
 * lo que nombra ya está en el pedido y tiene cantidad; lo demás (cambiar un corte por otro, por ejemplo)
 * queda para la IA. null = no corresponde.
 */
export function replaceInOrder(text: string, plain: string, products: Products, draft: DraftLine[]): Replacement | null {
  if (!MODIFY.test(plain) || SWAP.test(plain) || !draft.length) return null;
  const parsed = parseOrder(text, products, draft);
  if (!parsed.lines.length || parsed.questions.length || parsed.unknown.length) return null;
  if (!parsed.lines.every((l) => draft.some((d) => d.item === l.item))) return null;

  let next = draft;
  const questions: Question[] = [];
  const changed: DraftLine[] = [];
  for (const parsedLine of parsed.lines) {
    const old = next.filter((d) => d.item === parsedLine.item);
    // Si no dijo cómo lo quiere preparado, se mantiene la preparación que ya tenía.
    const preparacion = parsedLine.preparacion === DEFAULT_OPTION ? old[0].preparacion : parsedLine.preparacion;
    const line = { ...parsedLine, preparacion };
    const question = belowMinimum(line.catKey, line.item, line.mode, line.qty, line.preparacion);
    if (question) {
      questions.push({ ...question, choices: question.choices.map((c) => ({ ...c, replace: true })) });
      continue;
    }
    next = [...next.filter((d) => d.item !== line.item), line];
    changed.push(line);
  }
  return changed.length || questions.length ? { next, questions, changed } : null;
}

export const describeChange = (lines: DraftLine[]) => lines.map((l) => `• ${amountText(l)} de ${l.item.name}`).join("\n");
