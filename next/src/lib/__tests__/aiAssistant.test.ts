import { describe, expect, it } from "vitest";
import spec from "@/ai/asistente.json";
import productsData from "@/data/products.json";
import {
  buildResponseSchema,
  buildSystemPrompt,
  buildUserMessage,
  catalogIndex,
  readAssistantResponse,
} from "../aiAssistant";
import type { DraftLine } from "../orderParser";
import type { Products } from "../types";

const products = productsData.categories as unknown as Products;
const index = catalogIndex(products);
const line = (id: string, mode: "kilo" | "unidad", qty: number, preparacion = "Sin manipular"): DraftLine => ({
  catKey: index.get(id)!.catKey,
  item: index.get(id)!.item,
  mode,
  qty,
  preparacion,
});
const answer = (over: Record<string, unknown>) => ({
  intencion: "pedido",
  respuesta: "Anotado.",
  items: [],
  receta: null,
  dudas: [],
  noDisponibles: [],
  mostrarPrecios: [],
  ...over,
});
const add = (producto: string, modo: string, cantidad: number, preparacion = "Sin manipular", accion = "agregar") => ({
  accion,
  producto,
  modo,
  cantidad,
  preparacion,
});
const short = (d: DraftLine[]) => d.map((l) => `${l.item.name}|${l.mode}|${l.qty}`);

describe("asistente.json", () => {
  it("los ids no se repiten", () => {
    expect(index.size).toBe(Object.values(products).reduce((n, c) => n + c.items.length, 0));
  });
  it("el esquema se completa con el catálogo y no queda ningún enum vacío", () => {
    const schema = buildResponseSchema(products);
    expect(schema.$defs.producto.enum).toContain("vacio");
    expect(schema.$defs.preparacion.enum).toContain("Para milanesa");
    expect(JSON.stringify(schema)).not.toContain('"enum":[]');
  });
  it("todos los objetos del esquema cierran propiedades y las exigen todas", () => {
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const o = node as Record<string, unknown>;
      if (o.type === "object") {
        expect(o.additionalProperties).toBe(false);
        expect(o.required).toEqual(Object.keys(o.properties as object));
      }
      Object.values(o).forEach(walk);
    };
    walk(spec.esquemaRespuesta);
  });
  it("los ejemplos solo usan productos, modos y preparaciones reales", () => {
    for (const example of spec.ejemplos) {
      const r = example.respuesta;
      const all = [...r.items, ...r.dudas.flatMap((d) => d.opciones)];
      for (const i of all) {
        const entry = index.get(i.producto);
        expect(entry, i.producto).toBeDefined();
        expect(Object.keys(entry!.item.venta)).toContain(i.modo);
        expect(["Sin manipular", ...(entry!.item.opcionesPreparacion || [])]).toContain(i.preparacion);
      }
      for (const id of r.mostrarPrecios as string[]) expect(index.has(id)).toBe(true);
      // Un ejemplo que la propia página rechazaría le enseñaría mal a la IA.
      const turn = readAssistantResponse(r, [], products)!;
      // El ejemplo bajo mínimo es el único donde la página agrega su propia pregunta.
      const small = example.mensaje === "quiero 1 kilo vacio";
      expect(turn.reply).toBe(small ? spec.limitesDeLaPagina.respuestaBajoMinimo : r.respuesta);
      expect(turn.questions).toHaveLength(r.dudas.length + (small ? 1 : 0));
    }
  });
  it("las instrucciones incluyen el catálogo y ningún precio", () => {
    const prompt = buildSystemPrompt(products);
    expect(prompt).toContain("vacio | Vacío");
    expect(prompt).not.toMatch(/\$\s?\d/);
    expect(prompt).toContain("Cortes con hueso (como el corte asado): 1000 g por persona");
    expect(prompt).toContain("dos significados");
    expect(prompt).toContain("Cortes magros, sin hueso: 550 g por persona");
  });
  it("el mensaje lleva el pedido actual y se recorta", () => {
    const sent = JSON.parse(buildUserMessage([line("vacio", "kilo", 3)], "a".repeat(5000)));
    expect(sent.pedidoActual[0]).toMatchObject({ producto: "vacio", cantidad: 3 });
    expect(sent.mensaje).toHaveLength(1000);
  });
});

describe("control de la respuesta de la IA", () => {
  it("agrega, reemplaza y quita", () => {
    const draft = [line("vacio", "kilo", 3), line("peceto", "unidad", 2, "Para milanesa")];
    const turn = readAssistantResponse(
      answer({
        items: [
          add("vacio", "kilo", 4, "Sin manipular", "reemplazar"),
          add("peceto", "unidad", 0, "Sin manipular", "quitar"),
          add("provoleta", "unidad", 2),
        ],
      }),
      draft,
      products
    )!;
    expect(short(turn.draft)).toEqual(["Vacío|kilo|4", "Provoleta|unidad|2"]);
    expect(draft[0].qty).toBe(3); // no modifica el original
  });
  it("verifica el mínimo contra el catálogo aunque la IA lo haya anotado", () => {
    const turn = readAssistantResponse(answer({ items: [add("vacio", "kilo", 1)] }), [], products)!;
    expect(turn.draft).toEqual([]);
    expect(turn.questions[0].text).toContain("mínimo es 3 kg");
    expect(turn.reply).toBe(spec.limitesDeLaPagina.respuestaBajoMinimo);
  });
  it("cambiar a menos del mínimo conserva lo anterior y la opción lo reemplaza", () => {
    const turn = readAssistantResponse(
      answer({ items: [add("vacio", "kilo", 1, "Sin manipular", "reemplazar")] }),
      [line("vacio", "kilo", 4)],
      products
    )!;
    expect(short(turn.draft)).toEqual(["Vacío|kilo|4"]);
    expect(turn.questions[0].choices.every((c) => c.replace)).toBe(true);
  });
  it("redondea fracciones y pasa a piezas lo que solo va entero", () => {
    const turn = readAssistantResponse(
      answer({ items: [add("molleja", "kilo", 1.5), add("peceto", "kilo", 4)] }),
      [],
      products
    )!;
    expect(short(turn.draft)).toEqual(["Molleja|kilo|2", "Peceto|unidad|2"]);
    expect(turn.notes).toHaveLength(2);
  });
  it("descarta lo inventado o imposible y no repite la respuesta de la IA", () => {
    const turn = readAssistantResponse(
      answer({
        respuesta: "Anoté tu salmón.",
        items: [
          add("salmon", "kilo", 2),
          add("peceto", "docena", 2),
          add("vacio", "kilo", 5000),
          add("vacio", "kilo", -1),
          add("vacio", "kilo", 3, "Ahumado"),
        ],
      }),
      [],
      products
    )!;
    expect(turn.draft).toEqual([]);
    expect(turn.reply).toBe(spec.limitesDeLaPagina.respuestaSegura);
  });
  it("reemplaza respuestas con precios o enlaces", () => {
    for (const respuesta of ["Sale $ 100", "Te hago 50% off", "Entrá a www.otro.com", ""]) {
      expect(readAssistantResponse(answer({ respuesta }), [], products)!.reply).toBe(
        spec.limitesDeLaPagina.respuestaSegura
      );
    }
  });
  it("fuera de tema no toca el pedido", () => {
    const draft = [line("vacio", "kilo", 3)];
    const turn = readAssistantResponse(
      answer({ intencion: "fuera_de_tema", items: [add("vacio", "kilo", 0, "Sin manipular", "quitar")] }),
      draft,
      products
    )!;
    expect(short(turn.draft)).toEqual(["Vacío|kilo|3"]);
  });
  it("las sugerencias no entran al pedido y respetan el mínimo", () => {
    const turn = readAssistantResponse(
      answer({ intencion: "asesoramiento", items: [add("vacio", "kilo", 1, "Sin manipular", "sugerir")] }),
      [],
      products
    )!;
    expect(turn.draft).toEqual([]);
    expect(short(turn.proposal)).toEqual(["Vacío|kilo|3"]);
    expect(turn.notes.join()).not.toContain("anoté");
  });
  it("recorta recetas largas y descarta pasos con importes", () => {
    const pasos = ["a".repeat(500), "Sale $ 100", "b", "c", "d"];
    const turn = readAssistantResponse(answer({ receta: { titulo: "Prueba", pasos } }), [], products)!;
    expect(turn.recipe!.steps).toHaveLength(3);
    expect(turn.recipe!.steps[0]).toHaveLength(140);
    expect(turn.recipe!.steps.join()).not.toContain("$");
  });
  it("completa con los pasos de la casa una receta del recetario", () => {
    const receta = { titulo: "hamburguesas CASERAS", pasos: [] };
    const turn = readAssistantResponse(answer({ receta }), [], products)!;
    expect(turn.recipe!.title).toBe("Hamburguesas caseras");
    expect(turn.recipe!.steps).toHaveLength(3);
    expect(turn.recipe!.extras).toContain("chorizo");
  });
  it("le pasa a la IA los nombres del recetario por corte, sin los pasos", () => {
    const prompt = buildSystemPrompt(products);
    expect(prompt).toContain("Roastbeef: Sopa de calabaza con roast beef desmechado");
    expect(prompt).not.toContain("Herví la calabaza");
  });
  it("rechaza lo que no tiene la forma esperada", () => {
    for (const bad of [null, "texto", {}, { intencion: "otra", items: [] }]) {
      expect(readAssistantResponse(bad, [], products)).toBeNull();
    }
  });
});
