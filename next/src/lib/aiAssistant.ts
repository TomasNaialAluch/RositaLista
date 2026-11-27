// Une las reglas de ai/asistente.json con el catálogo, y controla lo que devuelve la IA antes de que
// toque el pedido. No llama a ningún servicio: eso va en el servidor, que es el único que tiene la clave.
import spec from "@/ai/asistente.json";
import arbol from "@/data/arbol.json";
import asesor from "@/data/asesor.json";
import type { DraftLine, Question } from "./orderParser";
import { getMode, getSaleModes } from "./pricing";
import { DEFAULT_OPTION, getOptions } from "./preparation";
import { recipeByName, recipeIndex } from "./recipes";
import { EVERYTHING, type Route } from "./routing";
import { amountText, belowMinimum } from "./saleRules";
import { normalize } from "./search";
import type { ModeKey, Product, Products } from "./types";

export const productId = (name: string) =>
  normalize(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

interface CatalogEntry {
  catKey: string;
  category: string;
  item: Product;
}

export function catalogIndex(products: Products): Map<string, CatalogEntry> {
  return new Map(
    Object.entries(products).flatMap(([catKey, cat]) =>
      cat.items.map((item) => [productId(item.name), { catKey, category: cat.label, item }] as const)
    )
  );
}

/** Catálogo en texto, sin precios a propósito: la IA no los necesita y así no puede repetirlos mal. */
export function catalogText(products: Products): string {
  return [...catalogIndex(products)]
    .map(([id, { category, item }]) => {
      const modes = getSaleModes(item)
        .map((m) =>
          m.key === "kilo" ? `kilo (mínimo ${m.minQty} kg)` : `unidad (pieza de ~${m.pesoAproxKg} kg${m.aliasName ? `, "${m.aliasName}"` : ""})`
        )
        .join(" o ");
      return `${id} | ${item.name} | ${category} | ${modes} | preparaciones: ${getOptions(item).join(", ")}`;
    })
    .join("\n");
}

/** Porciones y platos de data/asesor.json: la misma base que usa el chat sin IA. */
export function portionsText(products: Products): string {
  const { asado, margen, asadoRepartirDesdePersonas, asadoCortes, extrasAsado, personasPorDefecto } = asesor.porciones;
  // Los acompañamientos se cuentan en unidades si el producto se vende suelto; si no, en kilos.
  const index = catalogIndex(products);
  const each = (n: number, name: string) => {
    const unit = index.get(productId(name))?.item.venta.unidad ? "unidad" : "kg";
    return `1 ${unit} de ${name} ${n === 1 ? "por persona" : `cada ${n} personas`}`;
  };
  return [
    "La palabra asado tiene dos significados, no los mezcles:",
    ...asado.significado.map((s) => `- ${s}`),
    `Porciones por persona en un asado (la comida). ${asado.criterio}`,
    `- Cortes con hueso (como el corte asado): ${asado.gramosCortesConHueso} g por persona`,
    `- Cortes magros, sin hueso: ${asado.gramosCortesMagros} g por persona`,
    `- Desde ${asadoRepartirDesdePersonas} personas, repartí entre ${asadoCortes.join(" y ")}, la mitad de la gente con cada uno.`,
    `- Acompañamientos: ${extrasAsado.map((e) => each(e.personasPorUnidad, e.producto)).join("; ")}.`,
    `Otros platos: los kilos por persona están en el recetario; sumá un ${Math.round((margen - 1) * 100)} % de margen.`,
    `Si no dicen cuántos son, preguntalo; para una receta suelta calculá para ${personasPorDefecto}.`,
  ].join("\n");
}

/** Qué carne va con cada plato (data/asesor.json) y el índice del recetario de la casa. */
export function cookbookText(route: Route = EVERYTHING): string {
  const { reglas } = asesor.guia;
  const chosen = asesor.guia.platos.filter((p) => route.platos.includes(p.plato));
  const platos = chosen.length ? chosen : asesor.guia.platos;
  return [
    ...reglas.map((r) => `- ${r}`),
    "Tipo de plato | cortes que van | cómo | evitar",
    ...platos.map((p) => `${p.plato} | ${p.cortes.join(", ")} | ${p.como} | ${p.evitar.join(", ")}`),
    "Recetario de la casa (corte: recetas)",
    recipeIndex(route.cortes),
  ].join("\n");
}

/** Las categorías que pide la rama; si no pide ninguna, todo el catálogo. */
export function scopedProducts(products: Products, route: Route): Products {
  const keys = Object.keys(products).filter((k) => route.categorias.includes(k));
  return keys.length ? Object.fromEntries(keys.map((k) => [k, products[k]])) : products;
}

/** Instrucciones para la IA: el tronco (siempre) y la rama elegida. Sin ruta, todo. No lleva datos del cliente. */
export function buildSystemPrompt(products: Products, route: Route = EVERYTHING): string {
  const { rol, limites, interpretacion, asesoramiento, estilo } = spec.instrucciones;
  const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");
  const branch = route.rama === "pedido" || route.rama === "receta" || route.rama === "consulta" ? arbol.ramas[route.rama] : null;
  const has = (section: string) => !branch || (branch.secciones as string[]).includes(section);
  const scoped = scopedProducts(products, route);
  const partial = Object.keys(scoped).length < Object.keys(products).length;
  const examples = spec.ejemplos
    .filter((e) => !branch || branch.ejemplos.includes(e.respuesta.intencion))
    .map((e) => `Cliente: ${e.mensaje}\nRespuesta: ${JSON.stringify(e.respuesta)}`)
    .join("\n\n");
  return [
    rol.join(" "),
    `## Límites\n${list(limites)}`,
    ...(has("interpretacion") ? [`## Cómo interpretar los mensajes\n${list(interpretacion)}`] : []),
    ...(has("asesoramiento") ? [`## Asesoramiento y recetas\n${list(asesoramiento)}`] : []),
    ...(has("porciones") ? [`## Porciones\n${portionsText(products)}`] : []),
    ...(has("guia") ? [`## Guía de cocina\n${cookbookText(route)}`] : []),
    `## Estilo\n${list(estilo)}`,
    `## Entrada\n${spec.formatoEntrada.descripcion}`,
    `## Catálogo${partial ? " (parcial: lo que no figure acá va en noDisponibles)" : ""} (id | nombre | categoría | formas de venta | preparaciones)\n${catalogText(scoped)}`,
    `## Ejemplos\n${examples}`,
  ].join("\n\n");
}

/** Esquema de respuesta con los ids y preparaciones reales: la IA no puede nombrar algo que no existe. */
export function buildResponseSchema(products: Products) {
  // En el JSON las dos listas van vacías (TypeScript las infiere como never[]).
  type Filled = Omit<typeof spec.esquemaRespuesta, "$defs"> & {
    $defs: Record<"producto" | "preparacion", { type: string; enum: string[] }> & { item: object };
  };
  const schema = structuredClone(spec.esquemaRespuesta) as unknown as Filled;
  const index = catalogIndex(products);
  schema.$defs.producto.enum = [...index.keys()];
  schema.$defs.preparacion.enum = [...new Set([...index.values()].flatMap((e) => getOptions(e.item)))];
  return schema;
}

export function buildUserMessage(draft: DraftLine[], message: string): string {
  return JSON.stringify({
    pedidoActual: draft.map((l) => ({
      producto: productId(l.item.name),
      modo: l.mode,
      cantidad: l.qty,
      preparacion: l.preparacion,
    })),
    mensaje: message.slice(0, spec.limitesDeLaPagina.largoMaximoMensajeCliente),
  });
}

export type Intent = "pedido" | "asesoramiento" | "consulta" | "confirmar" | "saludo" | "fuera_de_tema";

export interface AssistantTurn {
  intent: Intent;
  reply: string;
  /** El pedido que queda después de aplicar los cambios. */
  draft: DraftLine[];
  questions: Question[];
  /** Cortes recomendados: entran al pedido solo si el cliente acepta. */
  proposal: DraftLine[];
  /** `extras`: los otros ingredientes, solo en las recetas de la casa. */
  recipe: { title: string; steps: string[]; extras?: string } | null;
  notes: string[];
  unavailable: string[];
  showPrices: Product[];
}

const INTENTS: Intent[] = ["pedido", "asesoramiento", "consulta", "confirmar", "saludo", "fuera_de_tema"];
const UNSAFE = /\$|\bpesos\b|%|https?:|www\./i;

/** Si es del recetario, van los pasos de la casa. Si no, corta y sin importes aunque la IA se extienda. */
function readRecipe(raw: unknown): AssistantTurn["recipe"] {
  if (!isRecord(raw)) return null;
  const { pasosMaximosReceta, largoMaximoPaso } = spec.limitesDeLaPagina;
  const clean = (v: unknown) => {
    const text = asText(v);
    return UNSAFE.test(text) ? "" : text.slice(0, largoMaximoPaso);
  };
  const title = clean(raw.titulo);
  const house = recipeByName(title);
  if (house) return { title: house.nombre, steps: house.pasos, extras: house.ademas };
  const steps = asArray(raw.pasos).map(clean).filter(Boolean).slice(0, pasosMaximosReceta);
  return title && steps.length ? { title, steps } : null;
}
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const asText = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const sameLine = (a: DraftLine, b: DraftLine) =>
  a.item === b.item && a.mode === b.mode && a.preparacion === b.preparacion;

/** Comprueba que el item nombre algo real y con sentido. null = no sirve. */
function readItem(raw: unknown, index: Map<string, CatalogEntry>) {
  if (!isRecord(raw)) return null;
  const entry = index.get(asText(raw.producto));
  const mode = raw.modo;
  const qty = raw.cantidad;
  if (!entry || (mode !== "kilo" && mode !== "unidad")) return null;
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0) return null;
  if (qty > spec.limitesDeLaPagina.cantidadMaximaPorProducto) return null;
  const preparacion = asText(raw.preparacion) || DEFAULT_OPTION;
  if (!getOptions(entry.item).includes(preparacion)) return null;
  return { ...entry, mode: mode as ModeKey, qty, preparacion };
}

/** Aplica las reglas de venta a un item ya leído. null = ese corte no se vende así. */
function toLine(read: NonNullable<ReturnType<typeof readItem>>, notes: string[]): DraftLine | null {
  const { catKey, item, preparacion } = read;
  let mode = getMode(item, read.mode);
  let qty = read.qty;
  // Kilos de un corte que solo va por pieza: se pasa a piezas.
  const piece = getMode(item, "unidad");
  if (!mode && read.mode === "kilo" && piece) {
    mode = piece;
    qty = Math.max(1, Math.round(qty / piece.pesoAproxKg!));
  }
  if (!mode) return null;
  const line: DraftLine = { catKey, item, mode: mode.key, qty: Math.max(1, Math.ceil(qty - 1e-9)), preparacion };
  if (line.qty !== read.qty || line.mode !== read.mode) notes.push(`${item.name}: anoté ${amountText(line)}.`);
  return line;
}

/**
 * Convierte la respuesta de la IA en cambios seguros sobre el borrador. Nada de lo que llega se da por
 * bueno: lo que no cumple el catálogo se descarta. Devuelve null si la respuesta no tiene la forma
 * esperada (ahí la página puede usar el intérprete sin IA).
 */
export function readAssistantResponse(raw: unknown, draft: DraftLine[], products: Products): AssistantTurn | null {
  if (!isRecord(raw) || !INTENTS.includes(raw.intencion as Intent) || !Array.isArray(raw.items)) return null;
  const intent = raw.intencion as Intent;
  const index = catalogIndex(products);
  const notes: string[] = [];
  let rejected = false;
  let tooSmall = false;
  const questions: Question[] = [];
  const proposal: DraftLine[] = [];
  let next = draft.map((l) => ({ ...l }));

  // Fuera de tema o confirmación: el pedido no se toca, diga lo que diga el resto.
  const editable = intent !== "fuera_de_tema" && intent !== "confirmar";

  for (const rawItem of editable ? raw.items : []) {
    if (isRecord(rawItem) && rawItem.accion === "quitar") {
      const item = index.get(asText(rawItem.producto))?.item;
      const matches = next.filter((l) => l.item === item);
      // Si hay una sola línea de ese producto se saca aunque no coincidan modo o preparación.
      next = next.filter(
        (l) =>
          l.item !== item ||
          (matches.length > 1 && !(l.mode === rawItem.modo && l.preparacion === rawItem.preparacion))
      );
      continue;
    }
    const read = readItem(rawItem, index);
    const replacing = isRecord(rawItem) && rawItem.accion === "reemplazar";
    if (isRecord(rawItem) && rawItem.accion === "sugerir") {
      // Una sugerencia nunca baja del mínimo: se lleva a lo que se puede vender. No se avisa "anoté",
      // porque todavía no entra al pedido: la cantidad se ve en la propuesta.
      const minimum = read && read.mode === "kilo" ? getMode(read.item, "kilo")?.minQty : undefined;
      const line = read && toLine(minimum ? { ...read, qty: Math.max(read.qty, minimum) } : read, []);
      if (line) proposal.push(line);
      else rejected = true;
      continue;
    }
    if (read) {
      // Mínimos: se verifican contra el catálogo. Sumar a algo ya anotado por kilo sí vale.
      const alreadyByKilo = !replacing && next.some((l) => l.item === read.item && l.mode === "kilo");
      const question = alreadyByKilo
        ? null
        : belowMinimum(read.catKey, read.item, read.mode, read.qty, read.preparacion);
      if (question) {
        tooSmall = true;
        questions.push({ ...question, choices: question.choices.map((c) => ({ ...c, replace: replacing })) });
        continue;
      }
    }
    const line = read && toLine(read, notes);
    if (!line) {
      rejected = true;
      continue;
    }
    if (replacing) {
      next = [...next.filter((l) => l.item !== line.item), line];
    } else {
      const existing = next.find((l) => sameLine(l, line));
      if (existing) existing.qty += line.qty;
      else next.push(line);
    }
  }

  for (const q of editable ? asArray(raw.dudas) : []) {
    if (!isRecord(q)) continue;
    const choices = asArray(q.opciones).flatMap((o) => {
      const read = readItem(o, index);
      const line = read && toLine(read, []);
      return line ? [{ label: `${line.item.name} · ${amountText(line)}`, line }] : [];
    });
    if (choices.length) questions.push({ text: asText(q.pregunta) || "¿Cuál de estos querés?", choices });
  }

  // La página calcula los precios: una respuesta con importes, vacía o demasiado larga se reemplaza.
  const reply = asText(raw.respuesta);
  const unsafe =
    !reply || reply.length > spec.limitesDeLaPagina.largoMaximoRespuesta || UNSAFE.test(reply);

  return {
    intent,
    reply:
      unsafe || rejected
        ? spec.limitesDeLaPagina.respuestaSegura
        : tooSmall
          ? spec.limitesDeLaPagina.respuestaBajoMinimo
          : reply,
    draft: next,
    questions,
    proposal,
    recipe: editable ? readRecipe(raw.receta) : null,
    notes,
    unavailable: asArray(raw.noDisponibles).map(asText).filter(Boolean),
    showPrices: asArray(raw.mostrarPrecios).flatMap((id) => index.get(asText(id))?.item ?? []),
  };
}
