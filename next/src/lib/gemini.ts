// La IA del chat: Gemini (el modelo liviano) a través de Firebase AI Logic. No hay servidor propio ni
// clave en la página; Firebase hace de intermediario y App Check frena a quien no sea este sitio.
import { GoogleAIBackend, getAI, getGenerativeModel } from "firebase/ai";
import { buildResponseSchema, buildSystemPrompt } from "./aiAssistant";
import { sharedApp } from "./firebaseApp";
import type { AskModel } from "./assistantClient";
import type { Products } from "./types";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export function createGemini(products: Products): AskModel {
  const model = getGenerativeModel(getAI(sharedApp(), { backend: new GoogleAIBackend() }), {
    model: process.env.NEXT_PUBLIC_ASISTENTE_MODELO || DEFAULT_MODEL,
    systemInstruction: buildSystemPrompt(products),
    generationConfig: {
      // La respuesta tiene que cumplir el formato; igual se valida después contra el catálogo.
      responseMimeType: "application/json",
      responseJsonSchema: buildResponseSchema(products) as unknown as Record<string, unknown>,
      maxOutputTokens: 1200,
      temperature: 0.2,
    },
  });
  return async ({ message, past, signal }) => {
    const result = await model.generateContent(
      {
        contents: [
          ...past.map((t) => ({ role: t.role === "assistant" ? ("model" as const) : ("user" as const), parts: [{ type: "text" as const, text: t.content }] })),
          { role: "user" as const, parts: [{ type: "text" as const, text: message }] },
        ],
      },
      { signal }
    );
    return JSON.parse(result.response.text());
  };
}
