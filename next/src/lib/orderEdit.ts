// Cambiar o sacar cosas del pedido escribiendo ("el vacío que sean 4", "sacame el peceto"): lo resuelven
// reglas fijas, sin IA. Así funciona también con la IA en su tope o caída, y sin riesgo de que se la
// interprete como una suma nueva.
import { DEFAULT_OPTION } from "./preparation";
import { amountText, parseOrder, type DraftLine, type Question } from "./orderParser";
import { belowMinimum } from "./saleRules";
import { normalize } from "./search";
import type { Product, Products } from "./types";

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
  /** Respuesta del chat cuando no hay nada para cambiar todavía. */
  note?: string;
}

const BY = /\b(?:cambi\w*|reemplaz\w*) (.+?) por (.+)$/;
const INSTEAD = /^(.*?) ?\b(?:en vez|en lugar) del? (.+?)(?: (?:quiero|queria|pone|poneme|dame|pon) (.+))?$/;

/**
 * "4 kg de vacío en vez del asado", "cambiame el asado por vacío": sale un corte anotado y entra otro. Si no
 * dice cuánto y el que sale iba por kilo, entran los mismos kilos. null = no es un cambio de corte.
 */
function swapInOrder(plain: string, products: Products, draft: DraftLine[]): Replacement | null {
  const by = plain.match(BY);
  const instead = by ? null : plain.match(INSTEAD);
  const oldText = by?.[1] ?? instead?.[2];
  const newText = by?.[2] ?? (instead?.[3] || instead?.[1]);
  if (!oldText || !newText) return null;

  const named = (text: string) => {
    const p = parseOrder(text, products, draft);
    return [...p.lines, ...p.questions.flatMap((q) => q.choices.map((c) => c.line))].map((l) => l.item);
  };
  const outNames = new Set(named(oldText));
  const out = draft.filter((d) => outNames.has(d.item));
  if (!out.length) return null;

  let parsed = parseOrder(newText, products, draft);
  const wanted = parsed.lines[0]?.item ?? parsed.questions[0]?.choices[0]?.line.item;
  // Si el que entra ya estaba anotado, no queda claro cuánto: lo resuelve el resto del chat.
  if (!wanted || draft.some((d) => d.item === wanted)) return null;
  if (!parsed.lines.length && out[0].mode === "kilo") {
    const retry = parseOrder(`${out[0].qty} kg de ${wanted.name}`, products, draft);
    if (retry.lines.length) parsed = retry;
  }

  return {
    next: [...draft.filter((d) => !out.includes(d) && !parsed.lines.some((l) => l.item === d.item)), ...parsed.lines],
    questions: parsed.questions,
    changed: parsed.lines,
    note: `Saqué ${[...new Set(out.map((d) => d.item.name))].join(" y ")}.`,
  };
}

/** "Perdón, 3": se está corrigiendo. */
const SORRY = /\b(?:perdon|me equivoque)\b/;
/** Pide sumar de forma explícita. */
const ADD = /\b(?:suma\w*|sumo|agreg\w*|mas|otro|otra|otros|otras|tambien|ademas)\b/;
/** "3 kilos en total": es la cantidad final, no una suma. */
const TOTAL = /\ben total\b/;
/** Lo que se descarta al corregir: "no quiero 13 kg de carré", "no eran 5". */
const NEGATED = /^\W*(?:no+ )*no (?:quiero|queria|quise|era|eran|es|son|pedi|te pedi)\b/;
/** "no", "nono", "nonoo" al empezar la frase. */
const NO_WORD = /\b(?:no)+o*\b/g;
const HAS_NUMBER = /\d|\b(?:uno?|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte)\b/;
/** Parte en frases, separando lo que niega ("no quiero 13, quiero 3") de lo que pide. */
const CLAUSES = /[!?;\n]|,(?!\d)|\.(?!\d)|\bsino\b|(?<!\bno )\b(?=quiero\b|queria\b)/;

/**
 * "Cambiame el vacío a 4 kilos", "3 en total", "no quiero 13, quiero 3": la cantidad nueva reemplaza a la
 * anotada, no se suma. Solo actúa si todo lo que nombra ya está en el pedido; lo demás (cambiar un corte por
 * otro, por ejemplo) queda para la IA. `asked` es el corte sobre el que el chat acaba de preguntar al
 * corregir. null = no corresponde.
 */
export function replaceInOrder(
  text: string,
  plain: string,
  products: Products,
  draft: DraftLine[],
  asked?: Product,
  recent?: Product
): Replacement | null {
  const swap = swapInOrder(plain, products, draft);
  if (swap) return swap;
  if (!draft.length || SWAP.test(plain) || (ADD.test(plain) && !MODIFY.test(plain))) return null;
  const clauses = normalize(text).split(CLAUSES).map((c) => c.trim()).filter(Boolean);
  const negated = clauses.filter((c) => NEGATED.test(c));
  const correcting = MODIFY.test(plain) || TOTAL.test(plain) || SORRY.test(plain) || negated.length > 0 || /^(?:no)+o*\b/.test(plain);
  if (!correcting && !asked) return null;

  let wanted = clauses
    .filter((c) => !NEGATED.test(c))
    .join(", ")
    .replace(NO_WORD, " ")
    .replace(/\ben total\b|\bdel? pedido\b|\b(?:son|eran?|es)\b|\bperdon\b|\bme equivoque\b/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
  let parsed = parseOrder(wanted, products, draft);
  const inDraft = (item: Product) => draft.some((d) => d.item === item);

  // Lo que se niega no se anota nunca; solo sirve para saber de qué corte habla.
  const denied = negated.flatMap((c) => {
    const p = parseOrder(c.replace(NEGATED, ""), products, draft);
    return [...p.lines, ...p.questions.flatMap((q) => q.choices.map((x) => x.line))].map((l) => l.item).filter(inDraft);
  });
  // "3 kg en total" sin nombrar el corte: es el que se negó, el que se preguntó o el único anotado.
  const only = new Set(draft.map((d) => d.item)).size === 1 ? draft[0].item : undefined;
  const target = denied[0] ?? asked ?? only ?? (recent && inDraft(recent) ? recent : undefined);
  if (!parsed.lines.length && !parsed.questions.length && !parsed.unknown.length && HAS_NUMBER.test(wanted) && target) {
    wanted = `${wanted} de ${target.name}`;
    parsed = parseOrder(wanted, products, draft);
  }
  // Sin unidad ("3 en total") se entiende en la que ya estaba anotado.
  if (parsed.questions.length === 1 && !parsed.lines.length) {
    const item = parsed.questions[0].choices[0]?.line.item;
    const old = draft.find((d) => d.item === item);
    if (old) {
      const retry = parseOrder(wanted.replace(/\d+(\.\d+)?/, `$& ${old.mode === "kilo" ? "kg" : "piezas"}`), products, draft);
      if (retry.lines.length) parsed = retry;
    }
  }

  if (!parsed.lines.length) {
    // Solo dijo lo que no quiere ("no quiero 13 kg de carré"): no se suma, se pregunta cuánto.
    if (denied.length && !parsed.unknown.length && !parsed.questions.length) {
      const note = `No sumo nada. ¿Cuánto querés en total de ${denied[0].name}?`;
      return { next: draft, questions: [], changed: [], note };
    }
    return null;
  }
  if (parsed.questions.length || parsed.unknown.length) return null;
  if (!parsed.lines.every((l) => inDraft(l.item))) return null;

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

/**
 * "3 kg de carré" cuando ya hay carré anotado puede ser una corrección o una suma: en vez de adivinar, se
 * pregunta. Solo si el mensaje es únicamente cortes ya anotados y no pide sumar. null = no hay duda.
 */
export function askIfRepeated(text: string, plain: string, products: Products, draft: DraftLine[]): Question[] | null {
  if (!draft.length || ADD.test(plain)) return null;
  const parsed = parseOrder(text, products, draft);
  if (!parsed.lines.length || parsed.questions.length || parsed.unknown.length) return null;
  const questions: Question[] = [];
  for (const line of parsed.lines) {
    const old = draft.find(
      (d) => d.item === line.item && d.mode === line.mode && (line.preparacion === DEFAULT_OPTION || d.preparacion === line.preparacion)
    );
    if (!old) return null;
    const same = { ...line, preparacion: old.preparacion };
    questions.push({
      text: `Ya tenés ${amountText(old)} de ${line.item.name}. ¿Cómo lo dejo?`,
      choices: [
        { label: `Que sean ${amountText(same)}`, line: same, replace: true },
        { label: `Sumar ${amountText(same)} (${amountText({ ...same, qty: old.qty + same.qty })} en total)`, line: same },
      ],
    });
  }
  return questions;
}

export const describeChange = (lines: DraftLine[]) => lines.map((l) => `• ${amountText(l)} de ${l.item.name}`).join("\n");
