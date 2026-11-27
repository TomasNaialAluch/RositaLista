// Lógica del servidor del asistente, sin Firebase ni red: recibe el mensaje, controla límites y arma el
// pedido a la IA. La página vuelve a validar la respuesta (readAssistantResponse) antes de usarla.
import spec from "@/ai/asistente.json";
import productsData from "@/data/products.json";
import { buildResponseSchema, buildSystemPrompt, catalogIndex } from "@/lib/aiAssistant";
import type { Products } from "@/lib/types";

const products = productsData.categories as unknown as Products;
const index = catalogIndex(products);
// Se arman una sola vez: texto estable, para que la IA pueda reutilizarlo de la caché.
export const SYSTEM = buildSystemPrompt(products);
export const SCHEMA = buildResponseSchema(products);

const MAX_TEXT = spec.limitesDeLaPagina.largoMaximoMensajeCliente;
const MAX_HISTORY = 6;
const MAX_LINES = 40;

export interface Turn {
  role: "user" | "assistant";
  content: string;
}
export interface ModelRequest {
  system: string;
  schema: object;
  messages: Turn[];
}
export interface ModelResult {
  stopReason: string | null;
  text: string;
}
export interface Dependencies {
  callModel(request: ModelRequest): Promise<ModelResult>;
  /** Descuenta un uso. Devuelve false si ya no quedan (del cliente o del día). */
  consumeQuota(clientId: string): Promise<boolean>;
  log(message: string, error?: unknown): void;
}
export interface Reply {
  status: number;
  body: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Deja del pedido actual solo lo que existe en el catálogo: nada que escriba el cliente pasa tal cual. */
function readDraft(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_LINES).flatMap((line) => {
    if (!isRecord(line)) return [];
    const entry = index.get(text(line.producto, 80));
    const qty = line.cantidad;
    const mode = line.modo;
    if (!entry || (mode !== "kilo" && mode !== "unidad") || typeof qty !== "number" || !(qty > 0) || qty > 100) return [];
    const preparations = ["Sin manipular", ...(entry.item.opcionesPreparacion || [])];
    const preparacion = text(line.preparacion, 80);
    return [
      {
        producto: text(line.producto, 80),
        modo: mode,
        cantidad: qty,
        preparacion: preparations.includes(preparacion) ? preparacion : "Sin manipular",
      },
    ];
  });
}

/** Mensajes anteriores (para entender "sí, 3 kilos"), alternados y empezando por el cliente. */
function readHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  const turns = raw.slice(-MAX_HISTORY).flatMap((t) => {
    if (!isRecord(t) || (t.role !== "user" && t.role !== "assistant")) return [];
    const content = text(t.content, MAX_TEXT);
    return content ? [{ role: t.role, content } as Turn] : [];
  });
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns;
}

export async function handle(method: string, body: unknown, clientId: string, deps: Dependencies): Promise<Reply> {
  if (method !== "POST") return { status: 405, body: { error: "metodo" } };
  const message = isRecord(body) ? text(body.mensaje, MAX_TEXT) : "";
  if (!message) return { status: 400, body: { error: "mensaje" } };
  const input = body as Record<string, unknown>;

  try {
    // El límite se descuenta antes de llamar: así un abuso no genera costo.
    if (!(await deps.consumeQuota(clientId))) return { status: 429, body: { error: "limite" } };

    const result = await deps.callModel({
      system: SYSTEM,
      schema: SCHEMA,
      messages: [
        ...readHistory(input.anteriores),
        { role: "user", content: JSON.stringify({ pedidoActual: readDraft(input.pedidoActual), mensaje: message }) },
      ],
    });
    if (result.stopReason !== "end_turn") {
      deps.log(`La IA no completó la respuesta (${result.stopReason})`);
      return { status: 502, body: { error: "sin-respuesta" } };
    }
    return { status: 200, body: JSON.parse(result.text) };
  } catch (error) {
    deps.log("Falló el asistente", error);
    return { status: 502, body: { error: "sin-respuesta" } };
  }
}
