import { describe, expect, it } from "vitest";
import data from "@/data/products.json";
import { buildSystemPrompt } from "../aiAssistant";
import { askAssistant, type AskModel, type ModelRequest } from "../assistantClient";
import { navigatorPrompt, readRoute, routeMessage } from "../routing";
import type { Products } from "../types";

const products = data.categories as unknown as Products;
const route = (text: string) => routeMessage(text, products, []);
const answer = { intencion: "pedido", respuesta: "¡Anotado!", items: [], receta: null, dudas: [], noDisponibles: [], mostrarPrecios: [] };
/** Un modelo de mentira que anota lo que le piden. */
function fake(...replies: unknown[]) {
  const calls: ModelRequest[] = [];
  const model: AskModel = async (r) => {
    calls.push(r);
    return replies[Math.min(calls.length, replies.length) - 1];
  };
  return { model, calls };
}

describe("árbol: lo que decide la página", () => {
  it("un pedido claro lleva solo su categoría", () => {
    expect(route("3 kilos de vacio")).toMatchObject({ rama: "pedido", categorias: ["vacuno"] });
  });
  it("un plato baja hasta sus cortes y recetas", () => {
    const soup = route("quiero hacer una sopa de calabaza")!;
    expect(soup).toMatchObject({ rama: "receta", platos: ["Sopa o crema"], categorias: ["vacuno"] });
    const prompt = buildSystemPrompt(products, soup);
    expect(prompt).toContain("Sopa de calabaza con roast beef desmechado");
    expect(prompt).not.toContain("Hamburguesas caseras");
    expect(prompt).not.toContain("## Cómo interpretar");
    expect(prompt).not.toContain("chorizo-puro-cerdo |");
    expect(prompt.length).toBeLessThan(buildSystemPrompt(products).length * 0.6);
  });
  it("un precio va a consulta y lo vago queda en duda", () => {
    expect(route("cuanto sale la entraña?")).toMatchObject({ rama: "consulta" });
    expect(route("algo rico para el domingo")).toBeNull();
    expect(route("dale, la segunda")).toBeNull();
  });
});

describe("árbol: la navegadora", () => {
  it("lee un menú corto y su elección se valida", () => {
    expect(navigatorPrompt(products).length).toBeLessThan(2500);
    expect(readRoute({ rama: "receta", platos: ["Horno", "Inventado"], categorias: ["marte"] }, products).platos).toEqual(["Horno"]);
    expect(readRoute({ rama: "otra" }, products).rama).toBe("todo");
  });
  it("con duda son dos consultas: elegir y responder con esa rama", async () => {
    const { model, calls } = fake({ rama: "receta", platos: ["Horno"], categorias: [] }, answer);
    await askAssistant(model, "algo rico para el domingo", [], [], products);
    expect(calls).toHaveLength(2);
    expect(calls[1].system).toContain("Horno |");
    expect(calls[1].system).not.toContain("Salteado o wok |");
  });
  it("lo claro es una sola consulta y lo ajeno no llega a la segunda", async () => {
    const clear = fake(answer);
    await askAssistant(clear.model, "3 kilos de vacio", [], [], products);
    expect(clear.calls).toHaveLength(1);
    const off = fake({ rama: "fuera_de_tema", platos: [], categorias: [] });
    const turn = await askAssistant(off.model, "quien gano el mundial", [], [], products);
    expect(off.calls).toHaveLength(1);
    expect(turn?.intent).toBe("fuera_de_tema");
  });
  it("si con medio catálogo dice que no hay, pregunta de nuevo con todo", async () => {
    const { model, calls } = fake({ ...answer, noDisponibles: ["provoleta"] }, answer);
    await askAssistant(model, "3 kilos de vacio", [], [], products);
    expect(calls).toHaveLength(2);
    expect(calls[1].system).toContain("provoleta |");
  });
});
