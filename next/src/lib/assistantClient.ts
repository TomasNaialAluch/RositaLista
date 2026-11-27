// Habla con el servidor del asistente (functions/). Si no está configurado o falla, el chat sigue con
// las reglas fijas: nadie se queda sin poder pedir.
import { readAssistantResponse, buildUserMessage, type AssistantTurn } from "./aiAssistant";
import type { DraftLine } from "./orderParser";
import { money, priceParts, getSaleModes } from "./pricing";
import type { Products } from "./types";

export interface PastTurn {
  role: "user" | "assistant";
  content: string;
}

const TIMEOUT_MS = 30_000;
export const assistantUrl = () => process.env.NEXT_PUBLIC_ASISTENTE_URL ?? "";

export async function askAssistant(
  url: string,
  message: string,
  draft: DraftLine[],
  past: PastTurn[],
  products: Products,
  request: typeof fetch = fetch
): Promise<AssistantTurn | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...JSON.parse(buildUserMessage(draft, message)), anteriores: past }),
      signal: abort.signal,
    });
    if (!response.ok) return null;
    return readAssistantResponse(await response.json(), draft, products);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Lo que se muestra en el chat: la respuesta, la receta y los precios que se preguntaron. */
export function turnText(turn: AssistantTurn): string {
  const parts = [turn.reply];
  if (turn.recipe) {
    parts.push(`🍽️ ${turn.recipe.title}`, ...turn.recipe.steps.map((s, i) => `${i + 1}. ${s}`));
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
