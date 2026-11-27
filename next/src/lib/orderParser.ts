// Interpreta un pedido escrito en lenguaje natural ("3 kilos de vacío y 2 provoletas").
// Son reglas fijas, sin servidor ni IA: lo que no se entiende se pregunta, nunca se adivina el producto.
import { getSaleModes, money } from "./pricing";
import { amountText, belowMinimum } from "./saleRules";
import { DEFAULT_OPTION } from "./preparation";
import { normalize } from "./search";
import type { ModeKey, Product, Products, SaleMode } from "./types";

export interface DraftLine {
  catKey: string;
  item: Product;
  mode: ModeKey;
  qty: number;
  preparacion: string;
}
export interface Choice {
  label: string;
  line: DraftLine;
  /** Elegirla cambia lo que ya había de ese producto, en vez de sumarse. */
  replace?: boolean;
}
export interface Question {
  text: string;
  choices: Choice[];
}
export interface ParsedOrder {
  lines: DraftLine[];
  questions: Question[];
  notes: string[];
  unknown: string[];
}

interface Ref {
  catKey: string;
  item: Product;
  /** Modo implícito en el nombre usado (ej: "ventana" es la pieza entera del asado). */
  mode?: ModeKey;
}

// Formas cortas de nombrar un corte. Una forma que apunta a varios productos genera una pregunta.
const SHORT_NAMES: Record<string, string[]> = {
  asado: ["Asado del Medio"],
  "tira de asado": ["Asado del Medio"],
  colita: ["Colita de Cuadril"],
  cuadril: ["Colita de Cuadril"],
  lomo: ["Lomo Premium"],
  bola: ["Bola de Lomo"],
  roast: ["Roastbeef"],
  "roast beef": ["Roastbeef"],
  picada: ["Picada Especial"],
  "carne picada": ["Picada Especial"],
  pechuga: ["Suprema"],
  pata: ["Pata / Muslo"],
  muslo: ["Pata / Muslo"],
  "pata muslo": ["Pata / Muslo"],
  "pata y muslo": ["Pata / Muslo"],
  matambrito: ["Matambrito de Cerdo"],
  pechito: ["Pechito de Cerdo"],
  carre: ["Carré de Cerdo"],
  costillita: ["Ribs"],
  salchicha: ["Salchicha Fresca"],
  chinchu: ["Chinchulín"],
  "churrasquito de cerdo": ["Churrasquito"],
  "churrasquito cerdo": ["Churrasquito"],
  "churrasquito pollo": ["Churrasquito de Pollo"],
  churrasquito: ["Churrasquito", "Churrasquito de Pollo"],
  chorizo: ["Chorizo Puro Cerdo", "Chorizo Puro Cerdo Premium", "Chorizo Puro Cerdo c/ Morrón"],
  "chorizo premium": ["Chorizo Puro Cerdo Premium"],
  "chorizo con morron": ["Chorizo Puro Cerdo c/ Morrón"],
  "chorizo morron": ["Chorizo Puro Cerdo c/ Morrón"],
  morcilla: ["Morcilla Tipo Criolla", "Morcilla Vasca"],
  "morcilla criolla": ["Morcilla Tipo Criolla"],
  "morcilla vasca": ["Morcilla Vasca"],
  bife: ["Bife de Chorizo", "Bife Angosto", "Bife Ancho"],
};

const NUMBER_WORDS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, quince: 15, veinte: 20,
};

const FILLER_WORDS =
  "hola buenas buenos dia dias tardes noches quiero queria quisiera necesito dame mandame manda agrega agregame " +
  "agregar sumale suma sumame anota anotame pedir pedido hacer un una uno de del el la los las lo me por favor " +
  "porfa gracias y e o con para que mas tambien ademas otro otra si no te le se carne cortes corte porfis che " +
  "ponele poneme van va seria serian tambien eso nada mi en a al";

/** Singular aproximado, aplicado igual al texto del usuario y a los nombres del catálogo. */
function singular(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (/(ones|ines|ores)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && word !== "ribs" && !word.endsWith("dedos")) return word.slice(0, -1);
  return word;
}

const FILLER = new Set(FILLER_WORDS.split(" ").flatMap((w) => [w, singular(w)]));

const tokenize = (text: string) => text.split(/[^a-z0-9.]+/).map((w) => w.replace(/^\.+|\.+$/g, "")).filter(Boolean);
const canon = (text: string) => tokenize(normalize(text)).map(singular);

function buildIndex(products: Products): Map<string, Ref[]> {
  const index = new Map<string, Ref[]>();
  const byName = new Map<string, Ref>();
  const add = (alias: string, ref: Ref) => {
    const key = canon(alias).join(" ");
    const list = index.get(key) || [];
    if (!list.some((r) => r.item === ref.item)) index.set(key, [...list, ref]);
  };
  Object.entries(products).forEach(([catKey, cat]) =>
    cat.items.forEach((item) => byName.set(item.name, { catKey, item }))
  );
  Object.entries(SHORT_NAMES).forEach(([alias, names]) =>
    names.forEach((n) => {
      const ref = byName.get(n);
      if (ref) add(alias, ref);
    })
  );
  byName.forEach((ref, name) => {
    // El nombre completo manda sobre la forma corta ("churrasquito" es ambiguo aunque sea un nombre).
    if (!SHORT_NAMES[canon(name).join(" ")]) index.set(canon(name).join(" "), [ref]);
    const alias = ref.item.venta.unidad?.nombre;
    if (alias) index.set(canon(alias).join(" "), [{ ...ref, mode: "unidad" }]);
  });
  return index;
}

/** Pasa cantidades habladas a cifras ("un kilo y medio" → "1.5 kg") antes de separar los productos. */
function prepare(text: string): string {
  let t = normalize(text);
  t = t.replace(/(\d)\s*,\s*(\d)/g, "$1.$2");
  t = t.replace(/\b(3|tres) dedos\b/g, "tresdedos").replace(/\b(5|cinco) dedos\b/g, "cincodedos");
  t = t.replace(/(\d)\s*(kilogramos|kilos|kilo|kgs|kg|k)\b/g, "$1 kg").replace(/(\d)\s*(gramos|grs|gr|g)\b/g, "$1 gramos");
  t = t.replace(/\b(un |una )?media docena\b/g, "6").replace(/\b(un |una )?docena\b/g, "12");
  t = t.replace(/\b(un |una )?(cuarto)( kilo| kg| de kilo)\b/g, "0.25 kg");
  t = t.replace(/\b(kilogramos|kilos|kilo|kgs)\b/g, "kg");
  t = t.replace(/\b(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte)\b(?= (kg|y medio|gramos|pieza|unidad))/g, (w) => String(NUMBER_WORDS[w]));
  t = t.replace(/(\d+) kg y medio\b/g, (_, n) => `${Number(n) + 0.5} kg`);
  t = t.replace(/(\d+) y medio( kg)?\b/g, (_, n) => `${Number(n) + 0.5} kg`);
  t = t.replace(/\b1\/2\b|\bmedio( kg)\b/g, (m) => (m.includes("kg") ? "0.5 kg" : "0.5"));
  t = t.replace(/(^|[^a-z0-9.] ?)kg y medio\b/g, "$11.5 kg");
  t = t.replace(/(^|[,;\n] ?|\by )kg\b/g, "$11 kg");
  return t;
}

interface Match {
  start: number;
  end: number;
  refs: Ref[];
}

function findMatches(words: string[], index: Map<string, Ref[]>): Match[] {
  const matches: Match[] = [];
  for (let i = 0; i < words.length; ) {
    let found: Match | null = null;
    for (let len = Math.min(5, words.length - i); len > 0 && !found; len--) {
      const refs = index.get(words.slice(i, i + len).join(" "));
      if (refs) found = { start: i, end: i + len, refs };
    }
    if (found) {
      matches.push(found);
      i = found.end;
    } else i++;
  }
  // "roastbeef picada": la segunda palabra es la preparación, no otro producto.
  return matches.filter((m, n) => {
    const prev = matches[n - 1];
    const word = words.slice(m.start, m.end).join(" ");
    return !(prev && word === "picada" && prev.refs.some((r) => r.item.opcionesPreparacion?.includes("Picada")));
  });
}

const isNumber = (w: string) => /^\d+(\.\d+)?$/.test(w) || w in NUMBER_WORDS;

/** Corta el texto en tramos con un producto cada uno. */
function segments(text: string, index: Map<string, Ref[]>): string[][] {
  const protectedText = text.replace(/\bpata y muslo\b/g, "pata muslo");
  const rough = protectedText.split(/[,;\n+]|\.(?!\d)|\by\b|\bmas\b|\btambien\b|\bademas\b/);
  const out: string[][] = [];
  for (const part of rough) {
    const words = tokenize(part).map(singular);
    if (!words.length) continue;
    const matches = findMatches(words, index);
    let from = 0;
    for (let m = 1; m < matches.length; m++) {
      // El siguiente tramo arranca en la cantidad que antecede al producto, si la hay.
      let cut = matches[m].start;
      for (let i = cut - 1; i >= matches[m - 1].end; i--) if (isNumber(words[i])) cut = i;
      out.push(words.slice(from, cut));
      from = cut;
    }
    const last = words.slice(from);
    // "peceto, para milanesa" o "vacío, 3 kg": el dato suelto completa al producto anterior.
    const onlyDetail =
      matches.length === 0 &&
      out.length > 0 &&
      last.every((w) => FILLER.has(w) || isNumber(w) || /^(kg|gramo|pieza|unidad|entero|entera|milanesa|churrasco|banderita|tresdedos|cincodedos|marcado|deshuesado|cortado|solo)$/.test(w));
    const previousIsComplete = onlyDetail && last.some(isNumber) && out[out.length - 1].some(isNumber);
    if (onlyDetail && !previousIsComplete) out[out.length - 1] = [...out[out.length - 1], ...last];
    else out.push(last);
  }
  return out;
}

function findPreparation(words: string[], item: Product): string {
  const options = item.opcionesPreparacion || [];
  const has = (w: string) => words.includes(w);
  const pick = (needle: string) => options.find((o) => normalize(o).includes(needle));
  const found =
    (has("tresdedos") && pick("3 dedos")) ||
    (has("cincodedos") && pick("5 dedos")) ||
    (has("banderita") && pick("banderita")) ||
    (has("marcado") && pick("marcado")) ||
    (has("deshuesado") && pick("deshuesado")) ||
    (has("milanesa") && pick("milanesa")) ||
    (has("churrasco") && pick("churrasco")) ||
    (has("picada") && pick("picada"));
  return found || DEFAULT_OPTION;
}

interface Amount {
  value: number | null;
  unit: ModeKey | null;
  /** "un vacío": un artículo, no una cifra. */
  article: boolean;
}

function readAmount(words: string[], match: Match): Amount {
  const rest = words.map((w, i) => (i >= match.start && i < match.end ? "" : w));
  const unit: ModeKey | null = rest.some((w) => w === "kg" || w === "gramo")
    ? "kilo"
    : rest.some((w) => /^(pieza|unidad|entero|entera)$/.test(w))
      ? "unidad"
      : null;
  const digits = rest.find((w) => /^\d+(\.\d+)?$/.test(w));
  if (digits) {
    const value = Number(digits) / (rest.includes("gramo") ? 1000 : 1);
    return { value, unit, article: false };
  }
  const word = rest.find((w) => w in NUMBER_WORDS);
  if (word) return { value: NUMBER_WORDS[word], unit, article: NUMBER_WORDS[word] === 1 };
  return { value: null, unit, article: false };
}

export { amountText };

/** Arma la línea respetando las reglas de la página: cantidades enteras y mínimo de compra. */
function fit(ref: Ref, mode: SaleMode, qty: number, preparacion: string, notes: string[]): DraftLine {
  const whole = Math.max(mode.minQty, Math.ceil(qty - 1e-9));
  const line: DraftLine = { catKey: ref.catKey, item: ref.item, mode: mode.key, qty: whole, preparacion };
  if (whole !== qty) {
    const why = qty < mode.minQty && mode.minQty > 1 ? `el mínimo es ${mode.minQty} kg` : "se pide en cantidades enteras";
    notes.push(`${ref.item.name}: anoté ${amountText(line)} porque ${why}.`);
  }
  return line;
}

function resolve(ref: Ref, amount: Amount, words: string[], out: ParsedOrder, current: DraftLine[]) {
  const modes = getSaleModes(ref.item);
  const kilo = modes.find((m) => m.key === "kilo");
  const unidad = modes.find((m) => m.key === "unidad");
  const prep = findPreparation(words, ref.item);
  const { value } = amount;
  let { unit } = amount;
  if (!unit && ref.mode) unit = ref.mode;

  const choice = (mode: SaleMode, qty: number): Choice => {
    const line: DraftLine = { catKey: ref.catKey, item: ref.item, mode: mode.key, qty, preparacion: prep };
    const approx = mode.key === "unidad" ? ` de ~${mode.pesoAproxKg} kg` : "";
    return { label: `${amountText(line)}${approx} · ${money(qty * mode.unitPrice)}`, line };
  };
  const ask = (text: string, choices: Choice[]) => out.questions.push({ text, choices });

  if (value !== null && value <= 0) return;

  // Sumar a algo que ya está anotado por kilo no rompe el mínimo.
  const alreadyByKilo = current.some((l) => l.item === ref.item && l.mode === "kilo");
  const refuse = (kg: number) => {
    const question = alreadyByKilo ? null : belowMinimum(ref.catKey, ref.item, "kilo", kg, prep);
    if (question) out.questions.push(question);
    return !!question;
  };

  if (unit === "kilo" && value !== null) {
    if (refuse(value)) return;
    if (kilo) out.lines.push(fit(ref, alreadyByKilo ? { ...kilo, minQty: 1 } : kilo, value, prep, out.notes));
    else if (unidad) {
      const line = fit(ref, unidad, Math.max(1, Math.round(value / unidad.pesoAproxKg!)), prep, out.notes);
      out.lines.push(line);
      out.notes.push(`${ref.item.name} se vende por pieza (~${unidad.pesoAproxKg} kg): anoté ${amountText(line)}.`);
    }
    return;
  }

  const smallPiece = !!unidad && unidad.pesoAproxKg! < 0.5; // chorizos, morcillas, salchichas
  if (value !== null) {
    if (unidad && (unit === "unidad" || !kilo || amount.article || smallPiece)) {
      out.lines.push(fit(ref, unidad, value, prep, out.notes));
    } else if (kilo && !unidad && unit !== "unidad" && !amount.article) {
      if (!refuse(value)) out.lines.push(fit(ref, alreadyByKilo ? { ...kilo, minQty: 1 } : kilo, value, prep, out.notes));
    } else if (kilo && unidad) {
      if (value < kilo.minQty && refuse(value)) return;
      const n = Math.ceil(value);
      ask(`${ref.item.name}: ¿${value} kilos o ${n} ${n === 1 ? "pieza" : "piezas"}?`, [
        choice(kilo, Math.max(kilo.minQty, n)),
        choice(unidad, n),
      ]);
    } else if (kilo) {
      ask(`${ref.item.name} se vende por kilo. ¿Cuántos querés?`, [1, 2, 3].map((n) => choice(kilo, Math.max(kilo.minQty, 1) + n - 1)));
    }
    return;
  }

  if (unit === "unidad" && unidad) {
    out.lines.push(fit(ref, unidad, 1, prep, out.notes));
    return;
  }
  const choices: Choice[] = [];
  if (kilo) choices.push(choice(kilo, kilo.minQty), choice(kilo, kilo.minQty + 1));
  if (unidad) choices.push(...(smallPiece ? [6, 12] : [1]).map((n) => choice(unidad, n)));
  ask(`¿Cuánto querés de ${ref.item.name}? Elegí o escribilo (ej: “2 kg de ${ref.item.name.toLowerCase()}”).`, choices);
}

/** `current` es lo ya anotado en el chat: sirve para saber si una cantidad chica es una suma válida. */
export function parseOrder(text: string, products: Products, current: DraftLine[] = []): ParsedOrder {
  const out: ParsedOrder = { lines: [], questions: [], notes: [], unknown: [] };
  const index = buildIndex(products);

  for (const words of segments(prepare(text), index)) {
    const [match] = findMatches(words, index);
    if (!match) {
      const meaningful = words.filter((w) => !FILLER.has(w) && !isNumber(w) && w !== "kg");
      if (meaningful.length) out.unknown.push(words.join(" "));
      continue;
    }
    const amount = readAmount(words, match);
    if (match.refs.length === 1) {
      resolve(match.refs[0], amount, words, out, current);
      continue;
    }
    // Nombre ambiguo ("chorizo"): se pregunta cuál, ya con la cantidad pedida.
    const choices: Choice[] = [];
    for (const ref of match.refs) {
      const attempt: ParsedOrder = { lines: [], questions: [], notes: [], unknown: [] };
      resolve(ref, amount, words, attempt, current);
      const line = attempt.lines[0] ?? attempt.questions[0]?.choices[0]?.line;
      if (line) choices.push({ label: `${ref.item.name} · ${amountText(line)}`, line });
    }
    out.questions.push({ text: `¿Cuál de estos querés?`, choices });
  }
  return out;
}
