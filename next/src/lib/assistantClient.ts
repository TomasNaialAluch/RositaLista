// Consulta a la IA del chat. Si no está activada o falla, el chat sigue con las reglas fijas: nadie se
// queda sin poder pedir.
import arbol from "@/data/arbol.json";
import { buildResponseSchema, buildSystemPrompt, buildUserMessage, readAssistantResponse, scopedProducts, type AssistantTurn } from "./aiAssistant";
import type { DraftLine } from "./orderParser";
import { money, priceParts, getSaleModes } from "./pricing";
import { EVERYTHING, navigatorPrompt, navigatorSchema, readRoute, routeMessage, type Route } from "./routing";
import type { Products } from "./types";

export interface PastTurn {
  role: "user" | "assistant";
  content: string;
}
export interface ModelRequest {
  /** Instrucciones y formato de respuesta de esta consulta. */
  system: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  message: string;
  past: PastTurn[];
  signal: AbortSignal;
}
/** Quien llama al modelo (ver gemini.ts). Devuelve la respuesta ya convertida de JSON, sin validar. */
export type AskModel = (request: ModelRequest) => Promise<unknown>;

const TIMEOUT_MS = 20_000;
export const assistantEnabled = () => process.env.NEXT_PUBLIC_ASISTENTE === "gemini";

/** La biblioteca de la IA se baja recién cuando alguien escribe. */
let loading: Promise<AskModel> | null = null;
export function loadAssistant(): Promise<AskModel> {
  loading ??= import("./gemini")
    .then((m) => m.createGemini())
    .catch((error) => {
      loading = null; // si falló la descarga, se reintenta en el próximo mensaje
      throw error;
    });
  return loading;
}

/** La IA navegadora: solo para los casos que la página no sabe ubicar. Si falla, se manda todo. */
async function navigate(model: AskModel, message: string, past: PastTurn[], products: Products, signal: AbortSignal): Promise<Route> {
  const last = [...past].reverse().find((t) => t.role === "assistant")?.content.slice(0, 300) ?? "";
  try {
    const raw = await model({
      system: navigatorPrompt(products),
      schema: navigatorSchema(products),
      maxTokens: 400,
      message: JSON.stringify({ ultimaRespuesta: last, mensaje: message.slice(0, 1000) }),
      past: [],
      signal,
    });
    return readRoute(raw, products);
  } catch (error) {
    if (signal.aborted) throw error;
    return EVERYTHING;
  }
}

export async function askAssistant(
  ask: AskModel | Promise<AskModel>,
  message: string,
  draft: DraftLine[],
  past: PastTurn[],
  products: Products
): Promise<AssistantTurn | null> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error("la IA tardó demasiado"));
    }, TIMEOUT_MS);
  });
  try {
    const request = async () => {
      const model = await ask;
      const route = routeMessage(message, products, draft) ?? (await navigate(model, message, past, products, abort.signal));
      if (route.rama === "fuera_de_tema") {
        // La respuesta es fija: no hace falta una segunda consulta.
        const reply = arbol.ramas.fuera_de_tema.respuesta;
        return readAssistantResponse({ intencion: "fuera_de_tema", respuesta: reply, items: [] }, draft, products);
      }
      const answer = async (path: Route) =>
        readAssistantResponse(
          await model({
            system: buildSystemPrompt(products, path),
            schema: buildResponseSchema(scopedProducts(products, path)) as unknown as Record<string, unknown>,
            maxTokens: 1200,
            message: buildUserMessage(draft, message),
            past,
            signal: abort.signal,
          }),
          draft,
          products
        );
      const turn = await answer(route);
      // "No tenemos" con medio catálogo a la vista puede ser falso: se repite con todo.
      const partial = Object.keys(scopedProducts(products, route)).length < Object.keys(products).length;
      return partial && turn?.unavailable.length ? answer(EVERYTHING) : turn;
    };
    return await Promise.race([request(), tooLong]);
  } catch (error) {
    console.warn("El asistente con IA no respondió; se usan las reglas.", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Lo que se muestra en el chat: la respuesta, la receta y los precios que se preguntaron. */
export function turnText(turn: AssistantTurn): string {
  const parts = [turn.reply];
  if (turn.recipe) {
    const { title, extras, steps } = turn.recipe;
    parts.push(`🍽️ ${title}`, ...(extras ? [`Además: ${extras}.`] : []), ...steps.map((s, i) => `${i + 1}. ${s}`));
  }
  for (const item of turn.showPrices) {
    const modes = getSaleModes(item).map((m) => {
      const { headline, note } = priceParts(m);
      return note ? `${headline} (${note})` : headline;
    });
    parts.push(`${item.name}: ${modes.join(" · ")}`);
  }
  if (turn.proposal.length) {
    const total = turn.proposal.reduce(
      (sum, l) => sum + l.qty * (getSaleModes(l.item).find((m) => m.key === l.mode)?.unitPrice ?? 0),
      0
    );
    parts.push(
      ...turn.proposal.map((l) => `• ${l.qty} ${l.mode === "kilo" ? "kg" : "u."} de ${l.item.name}`),
      `${money(total)} aprox. ¿Te lo agrego?`
    );
  }
  return [...parts, ...turn.notes].join("\n");
}
