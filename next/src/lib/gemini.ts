// La IA del chat: Gemini (el modelo liviano) a través de Firebase AI Logic. No hay servidor propio ni
// clave en la página; Firebase hace de intermediario y App Check frena a quien no sea este sitio.
import { GoogleAIBackend, getAI, getGenerativeModel } from "firebase/ai";
import { sharedApp } from "./firebaseApp";
import type { AskModel } from "./assistantClient";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export function createGemini(): AskModel {
  const ai = getAI(sharedApp(), { backend: new GoogleAIBackend() });
  return async ({ system, schema, maxTokens, message, past, signal }) => {
    // Crear el modelo no consulta nada: cada pedido lleva sus propias instrucciones (su rama del árbol).
    const model = getGenerativeModel(ai, {
      model: process.env.NEXT_PUBLIC_ASISTENTE_MODELO || DEFAULT_MODEL,
      systemInstruction: system,
      generationConfig: {
        // La respuesta tiene que cumplir el formato; igual se valida después contra el catálogo.
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        maxOutputTokens: maxTokens,
        temperature: 0.2,
      },
    });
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
