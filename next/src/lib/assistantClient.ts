// Consulta a la IA del chat. Si no está activada o falla, el chat sigue con las reglas fijas: nadie se
// queda sin poder pedir.
import { readAssistantResponse, buildUserMessage, type AssistantTurn } from "./aiAssistant";
import type { DraftLine } from "./orderParser";
import { money, priceParts, getSaleModes } from "./pricing";
import type { Products } from "./types";

export interface PastTurn {
  role: "user" | "assistant";
  content: string;
}
/** Quien llama al modelo (ver gemini.ts). Devuelve la respuesta ya convertida de JSON, sin validar. */
export type AskModel = (request: { message: string; past: PastTurn[]; signal: AbortSignal }) => Promise<unknown>;

const TIMEOUT_MS = 20_000;
export const assistantEnabled = () => process.env.NEXT_PUBLIC_ASISTENTE === "gemini";

/** La biblioteca de la IA se baja recién cuando alguien escribe. */
let loading: Promise<AskModel> | null = null;
export function loadAssistant(products: Products): Promise<AskModel> {
  loading ??= import("./gemini")
    .then((m) => m.createGemini(products))
    .catch((error) => {
      loading = null; // si falló la descarga, se reintenta en el próximo mensaje
      throw error;
    });
  return loading;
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
    const request = async () =>
      (await ask)({ message: buildUserMessage(draft, message), past, signal: abort.signal });
    return readAssistantResponse(await Promise.race([request(), tooLong]), draft, products);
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
