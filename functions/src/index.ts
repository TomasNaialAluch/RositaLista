// Cloud Function del asistente. La clave de la API vive solo acá, como secreto del proyecto.
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { defineInt, defineSecret, defineString } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { handle, type ModelRequest, type ModelResult } from "./handler";

const apiKey = defineSecret("ANTHROPIC_API_KEY");
const model = defineString("ASISTENTE_MODELO", { default: "claude-haiku-5-5" });
// Topes de gasto: consultas por persona y totales por día.
const perClient = defineInt("ASISTENTE_LIMITE_POR_PERSONA", { default: 40 });
const perDay = defineInt("ASISTENTE_LIMITE_DIARIO", { default: 500 });

initializeApp();

async function consumeQuota(clientId: string): Promise<boolean> {
  const db = getFirestore();
  const day = new Date().toISOString().slice(0, 10);
  // Se guarda una huella, no la dirección de la persona.
  const who = createHash("sha256").update(`${day}:${clientId}`).digest("hex").slice(0, 32);
  const total = db.doc(`usoAsistente/${day}`);
  const mine = db.doc(`usoAsistente/${day}/personas/${who}`);
  return db.runTransaction(async (tx) => {
    const [t, m] = await Promise.all([tx.get(total), tx.get(mine)]);
    if ((t.get("usos") ?? 0) >= perDay.value() || (m.get("usos") ?? 0) >= perClient.value()) return false;
    tx.set(total, { usos: FieldValue.increment(1) }, { merge: true });
    tx.set(mine, { usos: FieldValue.increment(1) }, { merge: true });
    return true;
  });
}

async function callModel({ system, schema, messages }: ModelRequest): Promise<ModelResult> {
  const client = new Anthropic({ apiKey: apiKey.value(), timeout: 25_000, maxRetries: 1 });
  const name = model.value();
  // En los modelos que lo admiten, si declinan un pedido la API lo reintenta con otro en la misma
  // llamada. Haiku no tiene ese reintento: ahí la página sigue con las reglas fijas.
  const fallback = /^claude-(opus-5|sonnet-5-5|fable-5)/.test(name)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};
  const response = await client.beta.messages.create({
    model: name,
    max_tokens: 4000,
    ...fallback,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages,
    output_config: { effort: "low", format: { type: "json_schema", schema: schema as Record<string, unknown> } },
  });
  logger.info("uso", response.usage);
  const text = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  return { stopReason: response.stop_reason, text };
}

export const asistente = onRequest(
  { region: "southamerica-east1", secrets: [apiKey], maxInstances: 3, timeoutSeconds: 60, invoker: "public" },
  async (request, response) => {
    const reply = await handle(request.method, request.body, request.ip ?? "desconocido", {
      callModel,
      consumeQuota,
      log: (message, error) => logger.error(message, error),
    });
    response.status(reply.status).set("Cache-Control", "no-store").json(reply.body);
  }
);
