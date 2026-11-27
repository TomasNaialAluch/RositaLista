import { describe, expect, it, vi } from "vitest";
import productsData from "@/data/products.json";
import { askAssistant, turnText, type AskModel } from "../assistantClient";
import type { Products } from "../types";

const products = productsData.categories as unknown as Products;

const answer = {
  intencion: "pedido",
  respuesta: "¡Anotado!",
  items: [{ accion: "agregar", producto: "vacio", modo: "kilo", cantidad: 3, preparacion: "Sin manipular" }],
  receta: null,
  dudas: [],
  noDisponibles: [],
  mostrarPrecios: [],
};

describe("la página frente a la IA", () => {
  const replies = (value: unknown): AskModel => async () => value;

  it("manda el pedido actual y usa la respuesta válida", async () => {
    let sent = "";
    const ask: AskModel = async (r) => {
      sent = r.message;
      return answer;
    };
    const turn = await askAssistant(ask, "3 kg de vacío", [], [], products);
    expect(JSON.parse(sent)).toEqual({ pedidoActual: [], mensaje: "3 kg de vacío" });
    expect(turn?.draft[0].qty).toBe(3);
    expect(turnText(turn!)).toContain("¡Anotado!");
  });
  it("devuelve null (y el chat usa las reglas) si falla o responde cualquier cosa", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: AskModel = async () => {
      throw new Error("sin cupo");
    };
    for (const ask of [replies({ cualquier: "cosa" }), replies("texto"), broken]) {
      expect(await askAssistant(ask, "hola", [], [], products)).toBeNull();
    }
  });
  it("si tarda demasiado, corta", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = askAssistant(() => new Promise(() => {}), "hola", [], [], products);
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await result).toBeNull();
    vi.useRealTimers();
  });
});
