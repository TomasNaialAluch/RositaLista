// El "carnicero" del chat: calcula cantidades por persona, da recetas cortas y sugiere qué sumar.
// Todo sale de data/asesor.json + products.json, sin IA. Nunca agrega nada solo: propone y el
// cliente confirma. Las cantidades siempre respetan lo mínimo que se puede vender.
import asesor from "@/data/asesor.json";
import { toSavedItem, type SavedRecipe } from "./account/data";
import { parseOrder, type Choice, type DraftLine } from "./orderParser";
import { recipes as recetas, type Recipe } from "./recipes";
import { getMode, money } from "./pricing";
import { DEFAULT_OPTION } from "./preparation";
import { amountText } from "./saleRules";
import { normalize } from "./search";
import type { Products } from "./types";

const { porciones } = asesor;

/** Lo que el chat recuerda entre mensajes mientras pregunta. */
export interface Memory {
  people?: number;
  /** "asado" o el texto del plato que mencionó. */
  topic?: string;
  waiting?: "people" | "topic";
}

export interface Advice {
  text: string;
  /** Respuestas rápidas: se envían como si el cliente las escribiera. */
  replies?: string[];
  /** Cortes propuestos, que solo entran al pedido si el cliente acepta. */
  proposal?: DraftLine[];
  /** Receta que se puede guardar en la cuenta. */
  recipe?: SavedRecipe;
  /** Agregados sueltos: tocar uno lo suma. */
  extras?: Choice[];
  memory: Memory;
}

function find(products: Products, name: string) {
  for (const [catKey, category] of Object.entries(products)) {
    const item = category.items.find((i) => i.name === name);
    if (item) return { catKey, item };
  }
  return null;
}

/** Kilos por persona de un corte en un asado, según las bases de asesor.json. */
export function asadoPortion(cut?: string): number {
  const { gramosCortesConHueso, gramosCortesMagros } = porciones.asado;
  return (cut === "Cortes con hueso" ? gramosCortesConHueso : gramosCortesMagros) / 1000;
}

const grams = (kg: number) => (kg >= 1 ? `${kg} kg` : `${Math.round(kg * 1000)} g`);
const people = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;
const lineText = (l: DraftLine) => `${amountText(l)} de ${l.item.name}`;
const lineCost = (l: DraftLine) => l.qty * getMode(l.item, l.mode)!.unitPrice;
export const proposalTotal = (lines: DraftLine[]) => lines.reduce((s, l) => s + lineCost(l), 0);

/** La menor cantidad vendible que cubre los kilos necesarios. */
export function sellable(products: Products, name: string, kg: number, preparacion = DEFAULT_OPTION) {
  const ref = find(products, name);
  if (!ref) return null;
  const kilo = getMode(ref.item, "kilo");
  const piece = getMode(ref.item, "unidad");
  // Chorizos y similares se venden sueltos: si hace falta menos que el mínimo por kilo, van contados.
  const loose = !!piece && piece.pesoAproxKg! < 0.5 && !!kilo && kg < kilo.minQty;
  if (kilo && !loose) {
    const qty = Math.max(kilo.minQty, Math.ceil(kg - 1e-9));
    const line: DraftLine = { ...ref, mode: "kilo", qty, preparacion };
    return { line, kg: qty, minimum: kg < kilo.minQty ? `el mínimo por kilo es ${kilo.minQty} kg` : null };
  }
  const unit = getMode(ref.item, "unidad")!;
  const qty = Math.max(1, Math.ceil(kg / unit.pesoAproxKg! - 1e-9));
  const line: DraftLine = { ...ref, mode: "unidad", qty, preparacion };
  return {
    line,
    kg: qty * unit.pesoAproxKg!,
    minimum: !loose && kg < unit.pesoAproxKg! ? `se vende por pieza entera de ~${unit.pesoAproxKg} kg` : null,
  };
}

function extraChoice(products: Products, name: string, count: number): Choice | null {
  const ref = find(products, name);
  if (!ref) return null;
  const unit = getMode(ref.item, "unidad");
  const mode = unit ? "unidad" : "kilo";
  const qty = unit ? count : Math.max(getMode(ref.item, "kilo")!.minQty, count);
  const line: DraftLine = { ...ref, mode, qty, preparacion: DEFAULT_OPTION };
  return { label: `+ ${amountText(line)} de ${name} · ${money(lineCost(line))}`, line };
}

/** Acompañamientos que todavía no están en el pedido, en cantidad según las personas. */
export function suggestExtras(products: Products, draft: DraftLine[], count = porciones.personasPorDefecto): Choice[] {
  return porciones.extrasAsado
    .filter((e) => !draft.some((l) => l.item.name === e.producto))
    .flatMap((e) => extraChoice(products, e.producto, Math.ceil(count / e.personasPorUnidad)) ?? []);
}

export function asadoPlan(products: Products, count: number): Advice {
  const [main, second] = porciones.asadoCortes;
  // Con poca gente va un solo corte: el segundo tiene mínimo alto y sobraría demasiado.
  const cuts = count >= porciones.asadoRepartirDesdePersonas ? [main, second] : [main];
  const portions: string[] = [];
  const lines = cuts.flatMap((name) => {
    // La porción depende del corte: con hueso hace falta más que de uno magro.
    const perPerson = asadoPortion(find(products, name)?.item.cut);
    const sale = sellable(products, name, (count / cuts.length) * perPerson);
    if (!sale) return [];
    portions.push(`${grams(perPerson)} de ${name}`);
    return [sale.line];
  });
  return {
    text: [
      `Para un asado de ${people(count)} te recomiendo, con un poco de margen para que no falte:`,
      ...lines.map((l) => `• ${lineText(l)}`),
      `Calculé por persona ${portions.join(" y ")}${cuts.length > 1 ? ", la mitad de la gente con cada corte" : ""}.`,
      `Son ${money(proposalTotal(lines))} aprox. ¿Te lo agrego? Abajo tenés para completar la parrilla.`,
    ].join("\n"),
    proposal: lines,
    extras: suggestExtras(products, lines, count),
    memory: { people: count },
  };
}

export function recipeAdvice(products: Products, recipe: Recipe, count?: number): Advice {
  const diners = count ?? porciones.personasPorDefecto;
  // A la parrilla vale la porción de asado (ya con margen); el resto tiene la suya, más el margen.
  const base = recipe.kgPorPersona ?? asadoPortion(find(products, recipe.producto)?.item.cut);
  const needed = diners * base * (recipe.porcionDeAsado ? 1 : porciones.margen);
  const sale = sellable(products, recipe.producto, needed, recipe.preparacion)!;
  const yields = Math.floor(sale.kg / base + 1e-9);
  const quantity = sale.minimum
    ? `Para ${people(diners)} te alcanzaba con menos, pero ${sale.minimum}: llevás ${lineText(sale.line)}, que rinde para unas ${yields}.`
    : `Para ${people(diners)}: ${lineText(sale.line)} (con un poco de margen).`;
  const body = [quantity, `Además: ${recipe.ademas}.`, ...recipe.pasos.map((p, i) => `${i + 1}. ${p}`)];
  return {
    recipe: {
      id: recipe.id,
      title: recipe.nombre,
      text: body.join("\n"),
      items: [toSavedItem({ ...sale.line, category: sale.line.catKey, product: sale.line.item })],
    },
    text: [
      `🍽️ ${recipe.nombre}`,
      ...body,
      `${money(proposalTotal([sale.line]))} aprox. ¿Te agrego la carne?${count ? "" : " Si son otra cantidad, decime cuántos."}`,
    ].join("\n"),
    proposal: [sale.line],
    memory: { people: count, topic: recipe.nombre },
  };
}

const words = (text: string) => normalize(text).split(/[^a-z0-9]+/).filter(Boolean);

/** Recetas que mejor coinciden con lo escrito (varias si hay empate). */
export function matchRecipes(text: string): Recipe[] {
  const said = words(text);
  const scored = recetas.map((r) => ({
    r,
    score: r.claves.filter((c) => said.some((w) => w === c || w === `${c}s` || w === `${c}es`)).length,
  }));
  const best = Math.max(...scored.map((s) => s.score));
  return best > 0 ? scored.filter((s) => s.score === best).map((s) => s.r) : [];
}

const NUMBERS: Record<string, number> = {
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30,
};
const NUM = `(\\d{1,3}|${Object.keys(NUMBERS).join("|")})`;
const PEOPLE = [
  new RegExp(`\\b${NUM} (?:personas?|comensales|invitados|amigos|adultos|bocas)\\b`),
  new RegExp(`\\b(?:somos|seremos|vamos a ser|comemos|vienen|para) (?:como |unos |unas )?${NUM}\\b(?! ?(?:kg|kilos?|gramos|gr|piezas?|unidades?|y medio))`),
];

export function readPeople(plain: string): number | undefined {
  for (const pattern of PEOPLE) {
    const raw = plain.match(pattern)?.[1];
    const n = raw ? (NUMBERS[raw] ?? Number(raw)) : 0;
    if (n > 0 && n <= 200) return n;
  }
  return undefined;
}

const COOK = /\b(?:hacer|hago|hacemos|cocinar|cocino|preparar|preparo)\b/;
const RECIPE = /\breceta|\bcomo (?:hago|cocino|preparo|se hace|se cocina|puedo hacer)\b/;
// "un asado" es la comida; "asado del medio" o "2 kg de asado" es el corte.
const ASADO = /\b(?:un|el|para|hacer|hacemos|tengo) asado\b(?! del)|\bparrillada\b|^asado(?= para\b| somos\b|$)/;
const MEAL = /\b(?:comida|cena|almuerzo|juntada|reunion|cumple|cumpleanos)\b|\bcuanta carne\b|\bcuanto llevo\b/;
const SUGGEST = /\bque mas\b|\bno se (?:que|cuanto)\b|\brecomen|\bsugeri|\bsugerencia|\bconsejo|\bideas?\b|\balgo mas\b|\bacompanar\b/;

const askPeople = (memory: Memory): Advice => ({
  text: "¡Dale! ¿Cuántos van a ser?",
  replies: ["Somos 4", "Somos 6", "Somos 10"],
  memory: { ...memory, waiting: "people" },
});
const askTopic = (count: number): Advice => ({
  text: `Buenísimo, ${people(count)}. ¿Qué van a comer?`,
  replies: ["Asado", "Milanesas", "Al horno", "Estofado", "Salsa boloñesa"],
  memory: { people: count, waiting: "topic" },
});
const pickRecipe = (options: Recipe[], memory: Memory): Advice => ({
  text: "¿Cuál te tienta?",
  replies: options.slice(0, 5).map((r) => `Receta de ${r.nombre.toLowerCase()}`),
  memory,
});

/** Una receta pegada por el cliente: se toman solo nuestros cortes, llevados a lo que se puede vender. */
function pastedRecipe(text: string, products: Products, memory: Memory): Advice | null {
  const parsed = parseOrder(text, products);
  const notes: string[] = [];
  const lines = [...parsed.lines];
  parsed.questions.forEach((q) => {
    const first = q.choices[0];
    if (!first) return;
    lines.push(first.line);
    notes.push(`${first.line.item.name}: puse ${amountText(first.line)}, revisá que sea lo que querés.`);
  });
  if (!lines.length) return null;
  return {
    text: [
      "Para esa receta, de lo nuestro te hace falta:",
      ...lines.map((l) => `• ${lineText(l)}`),
      ...parsed.notes,
      ...notes,
      `Son ${money(proposalTotal(lines))} aprox. ¿Te lo agrego?`,
    ].join("\n"),
    proposal: lines,
    memory,
  };
}

/**
 * Decide si el mensaje es una consulta para el carnicero. Devuelve null si es un pedido común,
 * que lo resuelve el intérprete de pedidos.
 */
export function advise(text: string, products: Products, memory: Memory, draft: DraftLine[]): Advice | null {
  const plain = normalize(text).replace(/[^a-z0-9 \n]/g, " ").replace(/ +/g, " ").trim();

  if (/\bingredientes?\b/.test(plain) || (text.length > 160 && RECIPE.test(plain))) {
    const pasted = pastedRecipe(text, products, memory);
    if (pasted) return pasted;
  }

  const bare = plain.match(new RegExp(`^(?:somos |como |unos |unas )?${NUM}$`))?.[1];
  const said = readPeople(plain) ?? (memory.waiting === "people" && bare ? (NUMBERS[bare] ?? Number(bare)) : undefined);
  const count = said ?? memory.people;
  const dishes = matchRecipes(plain);

  if (RECIPE.test(plain)) {
    const exact = recetas.find((r) => plain.includes(normalize(r.nombre)));
    if (exact) return recipeAdvice(products, exact, count);
    if (dishes.length === 1) return recipeAdvice(products, dishes[0], count);
    if (dishes.length > 1) return pickRecipe(dishes, { people: count });
    const intro = pickRecipe(recetas, { people: count });
    return { ...intro, text: "Tengo estas recetas. ¿Cuál te tienta?" };
  }

  // "Quiero hacer un arroz con pollo" (o solo el nombre del plato) también pide la receta.
  const order = parseOrder(plain.replace(ASADO, " "), products, draft);
  const named = recetas.find((r) => plain.includes(normalize(r.nombre)));
  if (!ASADO.test(plain) && !order.lines.length && (named || (COOK.test(plain) && dishes.length))) {
    if (named) return recipeAdvice(products, named, count);
    if (dishes.length === 1) return recipeAdvice(products, dishes[0], count);
    return pickRecipe(dishes, { people: count });
  }

  // Si nombra cortes, es un pedido (la mención a "un asado" no cuenta como corte).
  if (order.lines.length || order.questions.length) return null;

  const wantsAsado = ASADO.test(plain) || (memory.waiting === "topic" && /\basado\b|\bparrilla\b/.test(plain));
  const answering =
    (memory.waiting === "people" && said !== undefined) || (memory.waiting === "topic" && (wantsAsado || dishes.length > 0 || /\bhorno\b/.test(plain)));

  if (readPeople(plain) !== undefined || wantsAsado || MEAL.test(plain) || answering) {
    const topic = wantsAsado ? "asado" : dishes.length ? plain : memory.topic;
    if (!count) return askPeople({ topic });
    if (topic === "asado") return asadoPlan(products, count);
    // Si ya veníamos hablando de una receta ("somos 2"), se recalcula esa misma.
    const current = recetas.find((r) => r.nombre === topic);
    const options = current ? [current] : topic ? matchRecipes(topic) : [];
    if (options.length === 1) return recipeAdvice(products, options[0], count);
    if (options.length > 1) return pickRecipe(options, { people: count });
    return askTopic(count);
  }

  if (SUGGEST.test(plain)) {
    return {
      text: draft.length
        ? "Para completar tu pedido, esto va muy bien. Tocá lo que quieras sumar, o contame si tenés un asado o una comida."
        : "Contame para qué es y cuántos son, y te armo el pedido. También te puedo pasar una receta.",
      extras: draft.length ? suggestExtras(products, draft, count) : undefined,
      replies: ["Es para un asado", "Es para una comida", "Quiero una receta"],
      memory: { people: count },
    };
  }

  return null;
}
